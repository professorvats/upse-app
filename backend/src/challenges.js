import { profileLookup } from './accounts.js';
import { createHmac, randomUUID } from 'node:crypto';
import { quizSummary } from './catalog.js';
import { loadQuiz, timedQuiz } from './content.js';
import { publicQuestion } from './quizzes.js';
import { practiceNames, practiceId } from './demo-leaderboard.js';
import { demoPlayers, practiceScore } from './multiplayer.js';

// An unconfigured room can receive invitations and participants before it has questions.
export const unselectedQuiz = { id: '', title: 'Quiz room', subject: '', questions: [] };

const duration = 30_000;

export const challengeCapacity = 50;
const roster = `SELECT p.id, p.name, p.is_host, a.*,
    CASE WHEN a.finished_at IS NOT NULL THEN COALESCE((SELECT CAST(SUM(points) AS INTEGER) FROM answers WHERE player_id=p.id), 0) ELSE 0 END AS score,
    current_answer.option_id AS selected
    FROM players p JOIN attempts a ON a.player_id=p.id
    LEFT JOIN answers current_answer ON current_answer.player_id=p.id AND current_answer.round_index=a.round_index
    WHERE p.code=? ORDER BY p.is_host DESC, p.id`;

function fail(statusCode, message) {
  throw Object.assign(new Error(message), { statusCode });
}

function stage(a) {
  if (a.finished_at !== null) return 'finished';
  return a.deadline_at === null ? 'notStarted' : 'playing';
}

export function rankFinishers(rows) {
  const finished = rows.filter(r => r.finished_at !== null).map(r => ({
    playerId: r.id, name: r.name, isDemo: Boolean(r.isDemo), score: r.score,
    totalTimeMs: r.total_ms, finishedAt: Number(r.finished_at),
  })).sort((a, b) => b.score - a.score || a.totalTimeMs - b.totalTimeMs || a.playerId.localeCompare(b.playerId));
  let rank = 0;
  return finished.map((r, i) => {
    if (!i || finished[i - 1].score !== r.score || finished[i - 1].totalTimeMs !== r.totalTimeMs) rank = i + 1;
    return { ...r, rank };
  });
}

function standings(rows) {
  return {
    finished: rankFinishers(rows),
    playing: rows.filter(r => stage(r) === 'playing').map(r => ({ playerId: r.id, name: r.name, isDemo: Boolean(r.isDemo), questionNumber: r.round_index + 1 })),
    notStarted: rows.filter(r => stage(r) === 'notStarted').map(r => ({ playerId: r.id, name: r.name })),
  };
}

export function addPracticePlayers(rows, room, quiz, settings, requests, time) {
  const invited = [];
  if (settings.demos && quiz.id) {
    for (const [i, demo] of demoPlayers(room, quiz, quiz.questions.length, true, time, duration).entries()) {
      rows.push({ ...demo, finished_at: settings.created_at, total_ms: (8+i*3)*1000*quiz.questions.length });
    }
  }
  if (room.mode === 'multiplayer') {
    for (const request of requests) {
      const name = practiceNames.find(n => practiceId(n) === request.demo_id);
      if (!name || rows.some(r => r.id === request.demo_id)) continue;
      const joinedAt = Number(request.joins_at);
      if (joinedAt >= Number(settings.closes_at)) continue;
      if (joinedAt > time) {
        invited.push({ profileId: request.demo_id, name });
        continue;
      }
      const stepMs = (8 + practiceNames.indexOf(name)) * 1000;
      const start = request.starts_at === null ? null : Number(request.starts_at);
      const rounds = start === null ? 0 : Math.min(quiz.questions.length, Math.floor((time - start) / stepMs));
      const score = practiceScore(room.code, name, quiz.questions.slice(0, rounds));
      const done = start !== null && rounds === quiz.questions.length;
      rows.push({ id: request.demo_id, name, isDemo: true, score, round_index: rounds, total_ms: rounds * stepMs,
        deadline_at: start === null ? null : start + (rounds + 1) * stepMs,
        finished_at: done ? start + rounds * stepMs : null });
    }
  }
  return invited;
}

export async function challengeState(db, room, player, time) {
  const quiz = JSON.parse(room.quiz);
  const settings = await db.get('SELECT * FROM challenges WHERE code=?', room.code);
  const rows = await db.all(roster, room.code);
  const mine = rows.find(r => r.id === player.id);
  const attempt = stage(mine);
  const playing = attempt === 'playing';
  const finished = attempt === 'finished';
  const answers = finished ? await db.all('SELECT round_index, option_id FROM answers WHERE player_id=?', player.id) : [];
  const choices = new Map(answers.map(a => [a.round_index, a.option_id]));
  const question = quiz.questions[mine.round_index];
  const selected = mine.selected ?? null;
  const open = time < Number(settings.closes_at);
  let invited = [];
  if (finished && open && mine.is_host && room.mode === 'multiplayer') {
    invited = await db.all(`SELECT p.id AS "profileId", p.name FROM room_invites i
      JOIN profiles p ON p.id=i.profile_id
      WHERE i.code=? AND i.expires_at>? AND NOT EXISTS (
        SELECT 1 FROM room_profiles rp WHERE rp.code=i.code AND rp.profile_id=i.profile_id
      ) ORDER BY p.name, p.id`, room.code, time);
  }
  const practice = room.mode === 'multiplayer'
    ? await db.all('SELECT * FROM practice_invites WHERE code=? ORDER BY joins_at, demo_id', room.code) : [];
  const scheduled = addPracticePlayers(rows, room, quiz, settings, practice, time);
  if (finished && mine.is_host && open) invited.push(...scheduled);
  return {
    code: room.code, mode: room.mode, sessionMinutes: quiz.sessionMinutes, randomCount: quiz.randomCount, publishedCount: quiz.publishedCount, quiz: quizSummary(quiz), visibility: settings.visibility, demoPlayers: Boolean(settings.demos),
    durationHours: (Number(settings.closes_at) - Number(settings.created_at)) / 3600000,
    status: open ? 'open' : 'closed', closesAt: Number(settings.closes_at),
    serverTime: time, creatorName: rows.find(r => r.is_host).name,
    you: { id: player.id, isCreator: Boolean(mine.is_host), attempt, selectedOptionId: playing ? selected : null },
    players: rows.map(r => ({ id: r.id, name: r.name, isCreator: Boolean(r.is_host), attempt: stage(r), isDemo: Boolean(r.isDemo) })),
    question: playing ? publicQuestion(question, mine.round_index) : null,
    deadlineAt: playing ? Number(mine.deadline_at) : null,
    canAdvance: playing && (selected !== null || time >= Number(mine.deadline_at)),
    reveal: null,
    result: finished ? { score: mine.score, maxScore: quiz.questions.length, answeredCount: answers.length } : null,
    review: finished ? quiz.questions.map((q, i) => ({ ...publicQuestion(q, i), correctOptionId: q.correctOptionId,
      explanation: q.explanation, selectedOptionId: choices.get(i) ?? null })) : null,
    standings: finished ? { ...standings(rows), invited } : null,
  };
}

export async function admitChallenge(db, room, profileToken, host, time, tokenHash, start = false) {
  if (!profileToken) fail(401, 'A profile is required.');
  const profile = await db.get(profileLookup + db.rowLock, tokenHash(profileToken), tokenHash(profileToken), Date.now());
  if (!profile) fail(401, 'A valid profile token is required.');
  const token = createHmac('sha256', profileToken).update('quiz-room/' + room.code).digest('base64url');
  const hash = tokenHash(token);
  let player = await db.get(`SELECT p.id, p.token_hash FROM room_profiles rp JOIN players p ON p.id=rp.player_id
    WHERE rp.code=? AND rp.profile_id=?`, room.code, profile.id);
  const settings = await db.get('SELECT closes_at FROM challenges WHERE code=?', room.code);
  const open = time < Number(settings.closes_at);
  if (!player) {
    if (!host && room.mode === 'solo') fail(403, 'Solo quizzes are private to the player.');
    if (!open) fail(409, 'This room is closed.');
    const { count } = await db.get('SELECT COUNT(*) AS count FROM players WHERE code=?', room.code);
    if (Number(count) >= challengeCapacity) fail(409, 'This room is full.');
    player = { id: randomUUID() };
    await db.run('INSERT INTO players VALUES (?,?,?,?,?)', player.id, room.code, profile.name, Number(host), hash);
    await db.run('INSERT INTO room_profiles VALUES (?,?,?)', player.id, room.code, profile.id);
    await db.run('INSERT INTO attempts (player_id) VALUES (?)', player.id);
  } else if (player.token_hash !== hash) {
    await db.run('INSERT INTO player_session_tokens VALUES (?,?) ON CONFLICT DO NOTHING', hash, player.id);
  }
  if (start && open && JSON.parse(room.quiz).id) await playChallenge(db, room, player, time, 'start');
  return { token, room: await challengeState(db, room, player, time) };
}

export async function playChallenge(db, room, player, time, action, body = {}) {
  const settings = ['close', 'visibility', 'start'].includes(action)
    ? await db.get('SELECT closes_at FROM challenges WHERE code=?', room.code) : null;
  const open = settings && time < Number(settings.closes_at);
  if (action === 'close' || action === 'visibility') {
    if (!player.is_host) fail(403, 'Only the creator can manage this room.');
    if (action === 'close') {
      if (open) await db.run('UPDATE challenges SET closes_at=? WHERE code=?', time, room.code);
    } else {
      if (!open) fail(409, 'This room is closed.');
      if (room.mode === 'solo' && (body.visibility === 'public' || body.demoPlayers)) fail(400, 'Solo quizzes are private.');
      const currentQuiz = JSON.parse(room.quiz);
      const quizId = body.quizId ?? currentQuiz.id;
      const published = body.questionCount === -1;
      const countChanged = published ? currentQuiz.randomCount !== undefined :
        body.questionCount !== undefined && (body.questionCount === 0
        ? !currentQuiz.randomCount : currentQuiz.randomCount || body.questionCount !== currentQuiz.questions.length);
      if (quizId !== currentQuiz.id || (quizId && countChanged)) {
        const started = await db.get(`SELECT 1 FROM attempts a JOIN players p ON p.id=a.player_id
          WHERE p.code=? AND (a.deadline_at IS NOT NULL OR a.finished_at IS NOT NULL) LIMIT 1`, room.code);
        if (started) fail(409, 'A player has started. Keep this quiz or create another room.');
        const quiz = !quizId ? unselectedQuiz : (published || body.questionCount === undefined) ? await loadQuiz(db, quizId)
          : await timedQuiz(db, {
            quizId, count: body.questionCount,
            previousRandomCount: currentQuiz.randomCount ? currentQuiz.questions.length : undefined,
          });
        if (!quiz) fail(404, 'Quiz not found.');
        room.quiz = JSON.stringify(quiz);
        await db.run('UPDATE rooms SET quiz=? WHERE code=?', room.quiz, room.code);
        await db.run('UPDATE challenges SET quiz_id=?,subject_id=? WHERE code=?', quiz.id, quizSummary(quiz).subjectId ?? '', room.code);
      }
      if (body.durationHours) {
        const current = await db.get('SELECT created_at FROM challenges WHERE code=?', room.code);
        const end = Number(current.created_at) + Math.min(body.durationHours, 24) * 3600000;
        if (end <= time) fail(409, 'Choose a duration that keeps the room open.');
        await db.run('UPDATE challenges SET closes_at=? WHERE code=?', end, room.code);
      }
      if (body.demoPlayers !== undefined) await db.run('UPDATE challenges SET demos=? WHERE code=?', Number(body.demoPlayers), room.code);
      await db.run('UPDATE challenges SET visibility=? WHERE code=?', body.visibility, room.code);
    }
    return;
  }
  const quiz = JSON.parse(room.quiz);
  if (!quiz.id) fail(409, 'Choose a quiz before starting.');
  const a = await db.get('SELECT * FROM attempts WHERE player_id=?', player.id);
  if (action === 'start') {
    if (stage(a) !== 'notStarted') return;
    if (!open) fail(409, 'This room is closed.');
    await db.run('UPDATE attempts SET deadline_at=? WHERE player_id=?', time + (quiz.sessionMinutes ? Math.round(quiz.sessionMinutes * 60000) : duration), player.id);
    if (room.mode === 'multiplayer') {
      await db.run(`UPDATE practice_invites SET starts_at=CASE WHEN joins_at>? THEN joins_at ELSE ? END
        WHERE code=? AND starts_at IS NULL`, time, time, room.code);
    }
    return;
  }
  const q = quiz.questions[a.round_index];
  const combined = action === 'answer' && body.autoAdvance;
  const answerAt = index => db.get('SELECT option_id FROM answers WHERE player_id=? AND round_index=?', player.id, index);
  if (combined && (q.id !== body.questionId || stage(a) === 'finished')) {
    const index = quiz.questions.findIndex(question => question.id === body.questionId);
    if (index >= 0 && (index < a.round_index || stage(a) === 'finished') &&
      (await answerAt(index))?.option_id === body.optionId) return;
  }
  if (stage(a) !== 'playing' || q.id !== body.questionId) fail(409, 'This request is for a different question.');
  const choice = await answerAt(a.round_index);
  const expired = time >= Number(a.deadline_at);
  const session = Boolean(quiz.sessionMinutes);
  let elapsed = session || choice ? 0 : duration;
  if (action === 'answer') {
    if (choice && choice.option_id !== body.optionId) fail(409, 'This question has closed.');
    if (!choice) {
      if (expired) fail(409, 'This question has closed.');
      if (!session && time < Number(a.deadline_at) - duration) fail(409, 'The next question is starting.');
      if (!q.options.some(o => o.id === body.optionId)) fail(400, 'Invalid option.');
      await db.run('INSERT INTO answers VALUES (?,?,?,?)', player.id, a.round_index, body.optionId, Number(q.correctOptionId === body.optionId));
      if (!session) elapsed = Math.max(0, time + duration - Number(a.deadline_at));
    }
    if (!combined) {
      if (!choice) await db.run('UPDATE attempts SET total_ms=total_ms+? WHERE player_id=?', elapsed, player.id);
      return;
    }
  } else if (!choice && !expired) {
    fail(409, 'Answer the question first.');
  }

  if (!(session && expired) && a.round_index + 1 < quiz.questions.length) {
    await db.run('UPDATE attempts SET round_index=round_index+1, deadline_at=?, total_ms=total_ms+? WHERE player_id=?',
      session ? Number(a.deadline_at) : time + duration, elapsed, player.id);
  } else {
    if (session) elapsed = Math.round(quiz.sessionMinutes * 60000) - Math.max(0, Number(a.deadline_at) - time);
    await db.run('UPDATE attempts SET finished_at=?, deadline_at=NULL, total_ms=total_ms+? WHERE player_id=?', session && expired ? Number(a.deadline_at) : time, elapsed, player.id);
    await db.run(`INSERT INTO quiz_bests (profile_id, quiz_id, points)
      SELECT profile_id, ?, (SELECT CAST(COALESCE(SUM(points),0) AS INTEGER) FROM answers WHERE player_id=rp.player_id)
      FROM room_profiles rp WHERE player_id=?
      ON CONFLICT(quiz_id,profile_id) DO UPDATE SET points=excluded.points WHERE excluded.points>quiz_bests.points`,
    quiz.id, player.id);
  }

}

export async function listChallenges(db, time, { quizId, subjectId, limit = 50, offset = 0, feed }, profileId, createdOnly = false) {
  const home = feed === 'home';
  const owner = home ? 'host.profile_id IS NOT NULL' : 'FALSE';
  const filters = ['c.closes_at>?', "r.mode='multiplayer'"];
  const values = [time];
  if (createdOnly) {
    filters.push('EXISTS (SELECT 1 FROM room_profiles host WHERE host.player_id=h.id AND host.profile_id=?)');
    values.push(profileId);
  } else {
    filters.push("c.quiz_id<>''", home ? "(c.visibility='public' OR member.profile_id IS NOT NULL)" : "c.visibility='public'");
  }
  if (profileId && !createdOnly) {
    filters.push(`NOT EXISTS (SELECT 1 FROM room_profiles rp JOIN attempts own ON own.player_id=rp.player_id WHERE rp.code=c.code AND rp.profile_id=? AND own.finished_at IS NOT NULL)`);
    values.push(profileId);
  }
  if (quizId) { filters.push('c.quiz_id=?'); values.push(quizId); }
  if (subjectId) { filters.push('c.subject_id=?'); values.push(subjectId); }
  const rows = await db.all(`WITH page AS (
    SELECT c.code, c.closes_at, h.name AS "creatorName",
      ${home ? `CASE WHEN ${owner} THEN 1 ELSE 0 END AS owned,` : ''}
      CAST(COUNT(*) AS INTEGER) AS "playerCount",
      CAST(SUM(CASE WHEN a.deadline_at IS NOT NULL AND a.finished_at IS NULL THEN 1 ELSE 0 END) AS INTEGER) AS "playingCount",
      CAST(COUNT(a.finished_at) AS INTEGER) AS "finishedCount"
    FROM challenges c JOIN rooms r ON r.code=c.code JOIN players h ON h.code=c.code AND h.is_host=1
    ${home ? 'LEFT JOIN room_profiles host ON host.player_id=h.id AND host.profile_id=? LEFT JOIN room_profiles member ON member.code=c.code AND member.profile_id=?' : ''}
    JOIN players p ON p.code=c.code JOIN attempts a ON a.player_id=p.id WHERE ${filters.join(' AND ')}
    GROUP BY c.code,c.closes_at,h.name${home ? ',host.profile_id,member.profile_id,c.created_at' : ''}
    ${createdOnly ? '' : `HAVING ${home ? 'member.profile_id IS NOT NULL' : 'FALSE'} OR (COUNT(*) < ? AND COUNT(a.finished_at) < COUNT(*))`}
    ORDER BY ${home ? 'owned DESC,c.created_at DESC' : '"playerCount" DESC,c.closes_at'},c.code LIMIT ? OFFSET ?
  )
  SELECT page.*, r.quiz, (
    SELECT MAX(COALESCE((SELECT CAST(SUM(points) AS INTEGER) FROM answers WHERE player_id=p.id),0))
    FROM players p JOIN attempts a ON a.player_id=p.id
    WHERE p.code=page.code AND a.finished_at IS NOT NULL
  ) AS "topScore"
  FROM page JOIN rooms r ON r.code=page.code
  ${home ? 'JOIN challenges c ON c.code=page.code' : ''}
  ORDER BY ${home ? 'page.owned DESC,c.created_at DESC' : 'page."playerCount" DESC,page.closes_at'},page.code`,
  ...(home ? [profileId ?? null, profileId ?? null] : []), ...values, ...(createdOnly ? [] : [challengeCapacity]), Number(limit), Number(offset));
  return rows.map(({ closes_at, quiz, ...rest }) => ({ ...rest, closesAt: Number(closes_at), quiz: quizSummary(JSON.parse(quiz)) }));
}
