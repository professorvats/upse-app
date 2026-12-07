import { requireValue, quizSummary, publicQuestion, selectQuiz, selectCurated } from './catalog.js';

const hour = 3600000;
const round = 30000;
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function member(profile) {
  return {
    id: profile.id,
    name: profile.name,
    attempt: 'notStarted',
    answers: [],
    score: 0,
    elapsed: 0,
    deadline: null,
  };
}

function checkSettings(body, solo) {
  requireValue(
    body.visibility === undefined || ['private', 'public'].includes(body.visibility),
    400,
    'Invalid room visibility.',
  );
  requireValue(
    body.durationHours === undefined || [1, 24, 72, 168].includes(body.durationHours),
    400,
    'Invalid room duration.',
  );
  requireValue(
    body.demoPlayers === undefined || typeof body.demoPlayers === 'boolean',
    400,
    'Invalid opponents.',
  );
  requireValue(
    !solo || (body.visibility !== 'public' && !body.demoPlayers),
    400,
    'Solo quizzes are private.',
  );
}

function start(room, player, now) {
  if (player.attempt !== 'notStarted') return;
  requireValue(room.closes > now, 409, 'This room is closed.');
  requireValue(room.quiz.questions.length, 409, 'Choose a quiz before starting.');
  player.attempt = 'playing';
  player.started = now;
  player.deadline = now + (room.quiz.sessionMinutes ? Math.round(room.quiz.sessionMinutes * 60000) : round);
}

function demoResults(room) {
  if (!room.state.demoPlayers || !room.quiz.id) return [];
  return ['Riya', 'Arjun'].map((name, i) => ({
    id: 'demo-' + name.toLowerCase(),
    name,
    isDemo: true,
    attempt: 'finished',
    score: room.quiz.questions.filter(
      (q) => [...(room.code + name + q.id)].reduce((v, c) => (v * 31 + c.charCodeAt(0)) >>> 0, 0) % 4 !== 0,
    ).length,
    elapsed: room.quiz.questions.length * (8 + 3 * i) * 1000,
    finished: room.state.created,
  }));
}

function view(room, player, now) {
  const { state, quiz } = room;
  const players = [...state.players, ...demoResults(room)];
  const playing = player.attempt === 'playing',
    finished = player.attempt === 'finished';
  const index = player.answers.length;
  let standings = null;
  if (finished) {
    const scores = players
      .filter((p) => p.attempt === 'finished')
      .map((p) => ({
        playerId: p.id,
        name: p.name,
        score: p.score,
        totalTimeMs: p.elapsed,
        finishedAt: p.finished,
        isDemo: Boolean(p.isDemo),
      }))
      .sort(
        (a, b) => b.score - a.score || a.totalTimeMs - b.totalTimeMs || a.playerId.localeCompare(b.playerId),
      );
    let rank = 0;
    standings = {
      finished: scores.map((p, i) => {
        if (!i || p.score !== scores[i - 1].score || p.totalTimeMs !== scores[i - 1].totalTimeMs)
          rank = i + 1;
        return { ...p, rank };
      }),
      playing: players
        .filter((p) => p.attempt === 'playing')
        .map((p) => ({ playerId: p.id, name: p.name, questionNumber: p.answers.length + 1 })),
      notStarted: players
        .filter((p) => p.attempt === 'notStarted')
        .map((p) => ({ playerId: p.id, name: p.name })),
      invited:
        player.id === room.owner
          ? state.invites.filter((i) => i.until > now).map((i) => ({ profileId: i.id, name: i.name }))
          : [],
    };
  }
  return {
    code: room.code,
    mode: state.mode,
    visibility: state.visibility,
    quiz: state.summary,
    demoPlayers: state.demoPlayers,
    durationHours: state.durationHours,
    closesAt: room.closes,
    serverTime: now,
    status: room.closes > now ? 'open' : 'closed',
    creatorName: state.players[0].name,
    sessionMinutes: quiz.sessionMinutes,
    publishedCount: quiz.publishedCount,
    randomCount: quiz.randomCount,
    you: {
      id: player.id,
      isCreator: player.id === room.owner,
      attempt: player.attempt,
      selectedOptionId: null,
    },
    players: players.map((p) => ({
      id: p.id,
      name: p.name,
      attempt: p.attempt,
      isCreator: p.id === room.owner,
      isDemo: Boolean(p.isDemo),
    })),
    question: playing ? publicQuestion(quiz.questions[index], index) : null,
    deadlineAt: player.deadline,
    canAdvance: playing && now >= player.deadline,
    reveal: null,
    standings,
    result: finished
      ? {
          score: player.score,
          maxScore: quiz.questions.length,
          answeredCount: player.answers.filter(Boolean).length,
        }
      : null,
    review: finished
      ? quiz.questions.map((q, i) => ({
          ...publicQuestion(q, i),
          correctOptionId: q.correctOptionId,
          explanation: q.explanation,
          selectedOptionId: player.answers[i] ?? null,
        }))
      : null,
  };
}

export async function createRoom(db, profile, body, practice, now, curated = false) {
  const mode = practice ? (body.practiceOpponents ? 'multiplayer' : 'solo') : (body.mode ?? 'multiplayer');
  requireValue(['multiplayer', 'solo'].includes(mode), 400, 'Invalid mode.');
  checkSettings(body, mode === 'solo');
  const quiz = curated ? selectCurated(body.scope, body.questionCount) : selectQuiz(
    body.quizId,
    body.questionCount,
    practice || (mode === 'solo' && !body.quizId),
    body.minutes,
  );
  const state = {
    mode,
    visibility: body.visibility ?? 'private',
    durationHours: Math.min(body.durationHours ?? 24, 24),
    demoPlayers: Boolean(body.demoPlayers || (practice && body.practiceOpponents)),
    created: now,
    summary: quizSummary(quiz),
    players: [member(profile)],
    invites: [],
  };
  const room = { owner: profile.id, quiz, state, closes: now + state.durationHours * hour };
  if ((practice && body.practiceOpponents) || (curated && mode === 'solo')) start(room, state.players[0], now);
  for (let i = 0; i < 8; i++) {
    const { bytes } = await db.get('SELECT hex(randomblob(6)) AS bytes');
    room.code = bytes
      .match(/../g)
      .map((byte) => alphabet[parseInt(byte, 16) % alphabet.length])
      .join('');
    const result = await db.run(
      'INSERT INTO quiz_rooms(code, owner, closes, quiz, state) VALUES (:code,:owner,:end,:quiz,:state) ON CONFLICT(code) DO NOTHING',
      {
        ':code': room.code,
        ':owner': room.owner,
        ':end': room.closes,
        ':quiz': JSON.stringify(quiz),
        ':state': JSON.stringify(state),
      },
    );
    if (result.rowsAffected) return { token: profile.id, room: view(room, state.players[0], now) };
  }
  requireValue(false, 503, 'Please retry creating the room.');
}

function advance(room, player, body, answer, now) {
  const questions = room.quiz.questions;
  const index = questions.findIndex((q) => q.id === body.questionId);
  requireValue(index >= 0, 409, 'This request is for a different question.');
  if (index < player.answers.length && (!answer || player.answers[index] === body.optionId)) return;
  requireValue(
    player.attempt === 'playing' && index === player.answers.length,
    409,
    'This request is for a different question.',
  );
  const expired = now >= player.deadline,
    q = questions[index];
  if (answer) {
    requireValue(!expired, 409, 'This question has closed.');
    requireValue(
      q.options.some((o) => o.id === body.optionId),
      400,
      'Invalid option.',
    );
    player.score += Number(body.optionId === q.correctOptionId);
  } else requireValue(expired, 409, 'Answer the question first.');
  player.answers.push(answer ? body.optionId : null);
  const session = Boolean(room.quiz.sessionMinutes);
  if (!session) player.elapsed += Math.max(0, round - Math.max(0, player.deadline - now));
  if (index + 1 === questions.length || (session && expired)) {
    player.attempt = 'finished';
    player.finished = expired ? player.deadline : now;
    if (session) player.elapsed = player.finished - player.started;
    player.deadline = null;
  } else if (!session) player.deadline = now + round;
}

function changeSettings(room, body, now) {
  const { state } = room;
  checkSettings(body, state.mode === 'solo');
  requireValue(room.closes > now, 409, 'This room is closed.');
  const quizId = body.quizId ?? room.quiz.id;
  const count = body.questionCount;
  const countChanged =
    count !== undefined &&
    (count === -1
      ? room.quiz.randomCount !== undefined
      : count === 0
        ? !room.quiz.randomCount
        : room.quiz.randomCount || room.quiz.questions.length !== count);
  if (quizId !== room.quiz.id || (quizId && countChanged)) {
    requireValue(
      state.players.every((p) => p.attempt === 'notStarted'),
      409,
      'A player has already started.',
    );
    room.quiz = selectQuiz(
      quizId,
      count,
      false,
      undefined,
      room.quiz.randomCount ? room.quiz.questions.length : undefined,
    );
    state.summary = quizSummary(room.quiz);
  }
  if (body.durationHours !== undefined) {
    state.durationHours = Math.min(body.durationHours, 24);
    room.closes = state.created + state.durationHours * hour;
    requireValue(room.closes > now, 409, 'Choose a duration that keeps the room open.');
  }
  state.visibility = body.visibility ?? state.visibility;
  state.demoPlayers = body.demoPlayers ?? state.demoPlayers;
}

export async function accessRoom(db, profile, code, action, body, clock) {
  for (let retry = 0; retry < 8; retry++) {
    const row = await db.get('SELECT * FROM quiz_rooms WHERE code=:code', { ':code': code });
    requireValue(row, 404, 'Room not found.');
    const now = clock();
    const room = { ...row, quiz: JSON.parse(row.quiz), state: JSON.parse(row.state) };
    const { state } = room;
    let player = state.players.find((p) => p.id === profile.id);
    if (action === 'join' && !player) {
      requireValue(state.mode !== 'solo', 403, 'Solo quizzes are private.');
      requireValue(room.closes > now && state.players.length < 50, 409, 'Room is closed or full.');
      player = member(profile);
      state.players.push(player);
      state.invites = state.invites.filter((i) => i.id !== player.id);
    }
    requireValue(player, 401, 'Join this room to continue.');
    if (action === 'read') return view(room, player, now);
    if (action === 'settings' || action === 'close' || action === 'invites' || action === 'global-players')
      requireValue(room.owner === profile.id, 403, 'Only the creator can manage this room.');
    switch (action) {
      case 'join':
        if (body.start && room.closes > now && room.quiz.id) start(room, player, now);
        break;
      case 'start':
        start(room, player, now);
        break;
      case 'answers':
      case 'advance':
        advance(room, player, body, action === 'answers', now);
        break;
      case 'close':
        room.closes = Math.min(room.closes, now);
        break;
      case 'settings':
        changeSettings(room, body, now);
        break;
      case 'global-players': {
        const rows = await db.all(
          'SELECT id,name FROM quiz_profiles WHERE available_until>:now AND id<>:id ORDER BY name,id LIMIT 50',
          { ':now': now, ':id': profile.id },
        );
        return {
          players: rows.map((p) => ({
            ...p,
            invited: state.invites.some((i) => i.id === p.id && i.until > now),
            joined: state.players.some((m) => m.id === p.id),
          })),
        };
      }
      case 'invites': {
        requireValue(
          state.mode !== 'solo' && room.closes > now && state.players.length < 50,
          409,
          'Room is closed to invitations.',
        );
        const target = await db.get(
          'SELECT id,name FROM quiz_profiles WHERE id=:id AND available_until>:now',
          { ':id': body.profileId, ':now': now },
        );
        requireValue(target && !state.players.some((p) => p.id === target.id), 409, 'Player is unavailable.');
        state.invites = state.invites.filter((i) => i.id !== target.id && i.until > now);
        requireValue(state.invites.length < 50, 409, 'The invitation list is full.');
        state.invites.push({ ...target, until: Math.min(room.closes, now + hour) });
        break;
      }
      default:
        requireValue(false, 404, 'Unknown room action.');
    }
    // One conditional SQLite write commits the complete move. Re-evaluate from the winning revision on contention.
    const params = {
      ':state': JSON.stringify(state),
      ':end': room.closes,
      ':code': code,
      ':revision': row.revision,
    };
    const quizChanged = action === 'settings' && JSON.stringify(room.quiz) !== row.quiz;
    if (quizChanged) params[':quiz'] = JSON.stringify(room.quiz);
    const result = await db.run(
      `UPDATE quiz_rooms SET state=:state, closes=:end, revision=revision+1
      ${quizChanged ? ', quiz=:quiz' : ''} WHERE code=:code AND revision=:revision`,
      params,
    );
    if (result.rowsAffected) {
      const updated = view(room, player, now);
      return action === 'join' ? { token: profile.id, room: updated } : updated;
    }
  }
  requireValue(false, 409, 'Another player just updated this room. Please retry.');
}
