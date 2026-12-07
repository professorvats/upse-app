import { quizSummary } from './catalog.js';
import { addPracticePlayers, rankFinishers } from './challenges.js';

const day = 86_400_000;
const indiaOffset = 330 * 60_000;
const interval = 14;
const activity = () => ({ quizzes: 0, correct: 0, questions: 0 });
const dayKey = time => Math.floor((time + indiaOffset) / day);
const dateOf = key => new Date(key * day).toISOString().slice(0, 10);
const accuracy = ({ correct, questions }) => questions ? Math.round(100 * correct / questions) : null;
const metrics = data => ({ ...data, accuracy: accuracy(data) });
const comparison = (recent, previous) => previous.accuracy === null || recent.accuracy === null
  ? null : recent.accuracy - previous.accuracy;

export async function historyPage(db, profileId, limit, offset, time) {
  const attempts = await db.all(`SELECT rp.code, rp.player_id, r.quiz, r.mode, r.status, a.finished_at,
    c.demos, c.created_at, c.closes_at,
    (SELECT CAST(COALESCE(SUM(points),0) AS INTEGER) FROM answers WHERE player_id=rp.player_id) AS score,
    (SELECT CAST(COUNT(*) AS INTEGER) FROM answers WHERE player_id=rp.player_id) AS answered
    FROM room_profiles rp JOIN rooms r ON r.code=rp.code JOIN attempts a ON a.player_id=rp.player_id
    LEFT JOIN challenges c ON c.code=rp.code
    WHERE rp.profile_id=? AND a.finished_at IS NOT NULL ORDER BY a.finished_at DESC, rp.code LIMIT ? OFFSET ?`,
  profileId, limit, offset);

  const multiplayer = attempts.filter(row => row.mode === 'multiplayer');
  const roster = new Map();
  let practice = new Map();
  if (multiplayer.length) {
    const codes = JSON.stringify(multiplayer.map(row => row.code));
    const players = await db.all(`SELECT p.code, p.id, p.name, a.finished_at, a.total_ms,
      (SELECT CAST(COALESCE(SUM(points),0) AS INTEGER) FROM answers WHERE player_id=p.id) AS score
      FROM players p JOIN attempts a ON a.player_id=p.id
      WHERE a.finished_at IS NOT NULL AND p.code IN (${db.jsonTextList})`, codes);
    for (const [code, rows] of Map.groupBy(players, player => player.code)) roster.set(code, rows);
    practice = Map.groupBy(await db.all(`SELECT * FROM practice_invites WHERE code IN (${db.jsonTextList})`, codes), row => row.code);
  }

  return attempts.map(row => {
    const snapshot = JSON.parse(row.quiz);
    const quiz = quizSummary(snapshot);
    const players = roster.get(row.code);
    let placement = null;
    if (players && row.closes_at !== null) {
      addPracticePlayers(players, row, snapshot, row, practice.get(row.code) ?? [], time);
      const ranked = rankFinishers(players);
      const player = ranked.find(entry => entry.playerId === row.player_id);
      if (player && ranked.length > 1) placement = { rank: player.rank, total: ranked.length };
    }
    const correct = row.score;
    return { code: row.code, quiz, score: correct, finishedAt: Number(row.finished_at), answeredCount: row.answered,
      accuracy: accuracy({ correct, questions: quiz.questionCount }), placement };
  });
}

export async function playerProgress(db, profileId, time) {
  const end = dayKey(time);
  const start = end - interval + 1;
  const rows = await db.all(`SELECT a.player_id, a.finished_at, r.quiz
    FROM room_profiles rp JOIN attempts a ON a.player_id=rp.player_id JOIN rooms r ON r.code=rp.code
    WHERE rp.profile_id=? AND a.finished_at>=? AND a.finished_at<=?`,
  profileId, (start - interval) * day - indiaOffset, time);
  const days = new Map(Array.from({ length: interval }, (_, index) => [start + index, activity()]));
  const recent = activity();
  const previous = activity();
  const subjects = new Map();
  const answersByPlayer = new Map();
  if (rows.length) {
    const answers = await db.all(`SELECT player_id, round_index, points FROM answers
      WHERE player_id IN (${db.jsonTextList})`, JSON.stringify(rows.map(row => row.player_id)));
    for (const [id, results] of Map.groupBy(answers, answer => answer.player_id)) {
      answersByPlayer.set(id, new Map(results.map(answer => [answer.round_index, answer.points])));
    }
  }

  function add(target, correct, questions) { target.correct += correct; target.questions += questions; }

  for (const row of rows) {
    const key = dayKey(Number(row.finished_at));
    const current = key >= start;
    const totals = current ? recent : previous;
    const daily = days.get(key);
    const snapshot = JSON.parse(row.quiz);
    const quiz = quizSummary(snapshot);
    const answers = answersByPlayer.get(row.player_id);
    const seen = new Set();
    let correct = 0;
    snapshot.questions.forEach((question, index) => {
      const id = question.subjectId ?? quiz.subjectId ?? 'general';
      if (!subjects.has(id)) subjects.set(id, {
        id, title: question.subject ?? quiz.subject ?? 'General practice', recent: activity(), previous: activity(),
      });
      const subject = subjects.get(id)[current ? 'recent' : 'previous'];
      const points = answers?.get(index) ?? 0;
      if (!seen.has(id)) { subject.quizzes++; seen.add(id); }
      add(subject, points, 1);
      correct += points;
    });
    add(totals, correct, quiz.questionCount);
    totals.quizzes++;
    if (daily) { add(daily, correct, quiz.questionCount); daily.quizzes++; }
  }

  function compare(current, earlier) {
    const recent = metrics(current);
    const previous = metrics(earlier);
    return { recent, previous, accuracyChange: comparison(recent, previous) };
  }
  return {
    ...compare(recent, previous),
    days: [...days].map(([key, data]) => ({ date: dateOf(key), ...metrics(data) })),
    subjects: [...subjects.values()].map(({ id, title, recent, previous }) => ({ id, title, ...compare(recent, previous) }))
      .sort((a, b) => b.recent.questions - a.recent.questions || a.title.localeCompare(b.title)),
  };
}
