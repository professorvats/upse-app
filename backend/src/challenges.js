import { createHmac, randomUUID } from 'node:crypto';
import { quizSummary } from './catalog.js';
import { publicQuestion } from './quizzes.js';
import { demoPlayers } from './multiplayer.js';

const duration = 30_000;
const feedbackMs = 2500;
export const challengeCapacity = 50;
const roster = `SELECT p.id, p.name, p.is_host, a.*,
    COALESCE((SELECT CAST(SUM(points) AS INTEGER) FROM answers WHERE player_id=p.id), 0) AS score
    FROM players p JOIN attempts a ON a.player_id=p.id WHERE p.code=? ORDER BY p.is_host DESC, p.id`;

function fail(statusCode, message) {
  throw Object.assign(new Error(message), { statusCode });
}

function stage(a) {
  if (a.finished_at !== null) return 'finished';
  return a.deadline_at === null ? 'notStarted' : 'playing';
}

function standings(rows) {
  const finished = rows.filter(r => r.finished_at !== null).map(r => ({
    playerId: r.id, name: r.name, isDemo: Boolean(r.isDemo), score: r.score,
    totalTimeMs: r.total_ms, finishedAt: Number(r.finished_at),
  })).sort((a, b) => b.score - a.score || a.totalTimeMs - b.totalTimeMs || a.playerId.localeCompare(b.playerId));
  let rank = 0;
  return {
    finished: finished.map((r, i) => {
      if (!i || finished[i - 1].score !== r.score || finished[i - 1].totalTimeMs !== r.totalTimeMs) rank = i + 1;
      return { ...r, rank };
    }),
    playing: rows.filter(r => stage(r) === 'playing').map(r => ({ playerId: r.id, name: r.name, questionNumber: r.round_index + 1 })),
    notStarted: rows.filter(r => stage(r) === 'notStarted').map(r => ({ playerId: r.id, name: r.name })),
  };
}

export async function challengeState(db, room, player, time) {
  const quiz = JSON.parse(room.quiz);
  const settings = await db.get('SELECT * FROM challenges WHERE code=?', room.code);
  const rows = await db.all(roster, room.code);
  const mine = rows.find(r => r.id === player.id);
  const attempt = stage(mine);
  const playing = attempt === 'playing';
  const finished = attempt === 'finished';
  const answers = await db.all('SELECT round_index, option_id FROM answers WHERE player_id=?', player.id);
  const choices = new Map(answers.map(a => [a.round_index, a.option_id]));
  const question = quiz.questions[mine.round_index];
  const selected = choices.get(mine.round_index) ?? null;
  if (settings.demos) {
    for (const [i, demo] of demoPlayers(room, quiz, quiz.questions.length, true, time, duration).entries()) {
      rows.push({ ...demo, finished_at: settings.created_at, total_ms: (8+i*3)*1000*quiz.questions.length });
    }
  }
  return {
    code: room.code, quiz: quizSummary(quiz), visibility: settings.visibility,
    status: time < Number(settings.closes_at) ? 'open' : 'closed', closesAt: Number(settings.closes_at),
    serverTime: time, creatorName: rows.find(r => r.is_host).name,
    you: { id: player.id, isCreator: Boolean(mine.is_host), attempt, selectedOptionId: playing ? selected : null },
    players: rows.map(r => ({ id: r.id, name: r.name, isCreator: Boolean(r.is_host), attempt: stage(r), isDemo: Boolean(r.isDemo) })),
    question: playing ? publicQuestion(question, mine.round_index) : null,
    deadlineAt: playing ? Number(mine.deadline_at) : null,
    reveal: playing && (selected !== null || time >= Number(mine.deadline_at))
      ? { correctOptionId: question.correctOptionId, explanation: question.explanation } : null,
    result: finished ? { score: mine.score, maxScore: quiz.questions.length, answeredCount: answers.length } : null,
    review: finished ? quiz.questions.map((q, i) => ({ ...publicQuestion(q, i), correctOptionId: q.correctOptionId,
      explanation: q.explanation, selectedOptionId: choices.get(i) ?? null })) : null,
    standings: finished ? standings(rows) : null,
  };
}

export async function admitChallenge(db, room, profileToken, host, time, tokenHash) {
  if (!profileToken) fail(401, 'A profile is required.');
  const profile = await db.get('SELECT id, name FROM profiles WHERE token_hash=?' + db.rowLock, tokenHash(profileToken));
  if (!profile) fail(401, 'A valid profile token is required.');
  const token = createHmac('sha256', profileToken).update('quiz-room/' + room.code).digest('base64url');
  let player = await db.get('SELECT player_id AS id FROM room_profiles WHERE code=? AND profile_id=?', room.code, profile.id);
  if (!player) {
    const settings = await db.get('SELECT closes_at FROM challenges WHERE code=?', room.code);
    if (time >= Number(settings.closes_at)) fail(409, 'This room is closed.');
    const { count } = await db.get('SELECT COUNT(*) AS count FROM players WHERE code=?', room.code);
    if (Number(count) >= challengeCapacity) fail(409, 'This room is full.');
    player = { id: randomUUID() };
    await db.run('INSERT INTO players VALUES (?,?,?,?,?)', player.id, room.code, profile.name, Number(host), tokenHash(token));
    await db.run('INSERT INTO room_profiles VALUES (?,?,?)', player.id, room.code, profile.id);
    await db.run('INSERT INTO attempts (player_id) VALUES (?)', player.id);
  }
  return { token, room: await challengeState(db, room, player, time) };
}

export async function playChallenge(db, room, player, time, action, body = {}) {
  const settings = await db.get('SELECT closes_at FROM challenges WHERE code=?', room.code);
  const open = time < Number(settings.closes_at);
  if (action === 'close' || action === 'visibility') {
    if (!player.is_host) fail(403, 'Only the creator can manage this room.');
    if (action === 'close') {
      if (open) await db.run('UPDATE challenges SET closes_at=? WHERE code=?', time, room.code);
    } else {
      if (!open) fail(409, 'This room is closed.');
      await db.run('UPDATE challenges SET visibility=? WHERE code=?', body.visibility, room.code);
    }
    return;
  }
  const a = await db.get('SELECT * FROM attempts WHERE player_id=?', player.id);
  if (action === 'start') {
    if (stage(a) !== 'notStarted') return;
    if (!open) fail(409, 'This room is closed.');
    await db.run('UPDATE attempts SET deadline_at=? WHERE player_id=?', time + duration, player.id);
    return;
  }
  const quiz = JSON.parse(room.quiz);
  const q = quiz.questions[a.round_index];
  const combined = action === 'answer' && body.autoAdvance;
  const answerAt = index => db.get('SELECT option_id FROM answers WHERE player_id=? AND round_index=?', player.id, index);
  const feedbackFor = question => ({
    questionId: question.id, selectedOptionId: body.optionId, correctOptionId: question.correctOptionId,
    explanation: question.explanation, durationMs: feedbackMs,
  });

  if (combined && (q.id !== body.questionId || stage(a) === 'finished')) {
    const index = quiz.questions.findIndex(question => question.id === body.questionId);
    if (index >= 0 && (index < a.round_index || stage(a) === 'finished') &&
      (await answerAt(index))?.option_id === body.optionId) return feedbackFor(quiz.questions[index]);
  }
  if (stage(a) !== 'playing' || q.id !== body.questionId) fail(409, 'This request is for a different question.');
  const choice = await answerAt(a.round_index);
  const expired = time >= Number(a.deadline_at);
  let elapsed = choice ? 0 : duration;
  if (action === 'answer') {
    if (choice && choice.option_id !== body.optionId) fail(409, 'This question has closed.');
    if (!choice) {
      if (expired) fail(409, 'This question has closed.');
      if (time < Number(a.deadline_at) - duration) fail(409, 'The next question is starting.');
      if (!q.options.some(o => o.id === body.optionId)) fail(400, 'Invalid option.');
      await db.run('INSERT INTO answers VALUES (?,?,?,?)', player.id, a.round_index, body.optionId, Number(q.correctOptionId === body.optionId));
      elapsed = Math.max(0, time + duration - Number(a.deadline_at));
    }
    if (!combined) {
      if (!choice) await db.run('UPDATE attempts SET total_ms=total_ms+? WHERE player_id=?', elapsed, player.id);
      return;
    }
  } else if (!choice && !expired) {
    fail(409, 'Answer the question first.');
  }

  if (a.round_index + 1 < quiz.questions.length) {
    await db.run('UPDATE attempts SET round_index=round_index+1, deadline_at=?, total_ms=total_ms+? WHERE player_id=?',
      time + duration + (combined ? feedbackMs : 0), elapsed, player.id);
  } else {
    await db.run('UPDATE attempts SET finished_at=?, deadline_at=NULL, total_ms=total_ms+? WHERE player_id=?', time, elapsed, player.id);
    await db.run(`INSERT INTO quiz_bests (profile_id, quiz_id, points)
      SELECT profile_id, ?, (SELECT CAST(COALESCE(SUM(points),0) AS INTEGER) FROM answers WHERE player_id=rp.player_id)
      FROM room_profiles rp WHERE player_id=?
      ON CONFLICT(quiz_id,profile_id) DO UPDATE SET points=excluded.points WHERE excluded.points>quiz_bests.points`,
    quiz.id, player.id);
  }
  if (combined) return feedbackFor(q);
}

export async function listChallenges(db, time, { quizId, subjectId, limit = 50 }) {
  const filters = ["c.visibility='public'", 'c.closes_at>?'];
  const values = [time];
  if (quizId) { filters.push('c.quiz_id=?'); values.push(quizId); }
  if (subjectId) { filters.push('c.subject_id=?'); values.push(subjectId); }
  const rows = await db.all(`SELECT c.code, r.quiz, c.closes_at, h.name AS "creatorName",
    CAST(COUNT(*) AS INTEGER) AS "playerCount",
    CAST(COUNT(a.finished_at) AS INTEGER) AS "finishedCount",
    MAX(CASE WHEN a.finished_at IS NOT NULL THEN COALESCE((SELECT CAST(SUM(points) AS INTEGER)
      FROM answers WHERE player_id=p.id),0) END) AS "topScore"
    FROM challenges c JOIN rooms r ON r.code=c.code JOIN players h ON h.code=c.code AND h.is_host=1
    JOIN players p ON p.code=c.code JOIN attempts a ON a.player_id=p.id WHERE ${filters.join(' AND ')}
    GROUP BY c.code,r.quiz,c.closes_at,h.name HAVING COUNT(*) < ?
    ORDER BY "playerCount" DESC,c.closes_at,c.code LIMIT ?`, ...values, challengeCapacity, Number(limit));
  return rows.map(({ closes_at, quiz, ...rest }) => ({ ...rest, closesAt: Number(closes_at), quiz: quizSummary(JSON.parse(quiz)) }));
}
