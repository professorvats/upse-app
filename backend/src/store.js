import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { quizSummary } from './catalog.js';
import { publicQuestion } from './quizzes.js';

const roomAlphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const roundDuration = 30_000;

function fail(statusCode, message) {
  throw Object.assign(new Error(message), { statusCode });
}

function tokenHash(token) {
  return createHash('sha256').update(token).digest('hex');
}

export function createStore(database, now) {
  const getRoom = 'SELECT * FROM rooms WHERE code = ?';
  const addRoom = 'INSERT INTO rooms (code, mode, quiz) VALUES (?, ?, ?) ON CONFLICT(code) DO NOTHING';
  const addPlayer = 'INSERT INTO players VALUES (?, ?, ?, ?, ?)';
  const getPlayer = 'SELECT id, is_host FROM players WHERE code = ? AND token_hash = ?';
  const getAnswer = 'SELECT option_id FROM answers WHERE player_id = ? AND round_index = ?';
  const addAnswer = 'INSERT INTO answers VALUES (?, ?, ?, ?)';
  const countPlayers = 'SELECT CAST(COUNT(*) AS INTEGER) AS count FROM players WHERE code = ?';
  const allPlayersAnswered = `
    SELECT NOT EXISTS (
      SELECT 1 FROM players
      WHERE code = ? AND NOT EXISTS (
        SELECT 1 FROM answers WHERE player_id = players.id AND round_index = ?
      )
    ) AS closed
  `;
  const listPlayers = `
    SELECT id, name,
      EXISTS (SELECT 1 FROM answers WHERE player_id = id AND round_index = ?) AS has_answered,
      COALESCE((SELECT CAST(SUM(points) AS INTEGER) FROM answers WHERE player_id = id AND round_index < ?), 0) AS score
    FROM players WHERE code = ? ORDER BY score DESC, LOWER(name), id
  `;
  const listAnswers = 'SELECT round_index, option_id FROM answers WHERE player_id = ?';
  const startRound = "UPDATE rooms SET status = 'active', round_index = ?, deadline_at = ? WHERE code = ?";
  const finishRoom = "UPDATE rooms SET status = 'finished', deadline_at = NULL WHERE code = ?";
  const addProfile = 'INSERT INTO profiles (id, name, token_hash) VALUES (?, ?, ?)';
  const getProfile = 'SELECT id FROM profiles WHERE token_hash = ?';
  const linkProfile = `
    INSERT INTO room_profiles (player_id, code, profile_id) VALUES (?, ?, ?)
    ON CONFLICT (code, profile_id) DO NOTHING
  `;
  const recordBestScores = `
    INSERT INTO quiz_bests (profile_id, quiz_id, points)
    SELECT rp.profile_id, ?, CAST(SUM(a.points) AS INTEGER)
    FROM room_profiles AS rp JOIN answers AS a ON a.player_id = rp.player_id
    WHERE rp.code = ?
    GROUP BY rp.profile_id
    ORDER BY rp.profile_id
    ON CONFLICT (quiz_id, profile_id) DO UPDATE SET points = excluded.points
    WHERE excluded.points > quiz_bests.points
  `;
  const rankPlayers = slots => `
    WITH totals AS (
      SELECT profile_id AS "playerId", CAST(SUM(points) AS INTEGER) AS score,
        CAST(COUNT(*) AS INTEGER) AS "quizzesCompleted"
      FROM quiz_bests
      WHERE quiz_id IN (${slots})
      GROUP BY profile_id
    )
    SELECT CAST(RANK() OVER (ORDER BY score DESC) AS INTEGER) AS rank, "playerId", name, score, "quizzesCompleted"
    FROM totals JOIN profiles ON profiles.id = totals."playerId"
    ORDER BY score DESC, LOWER(name), "playerId"
    LIMIT 50
  `;

  async function roundClosed(db, room, time) {
    return room.status === 'active' && (
      time >= room.deadline_at ||
      Boolean((await db.get(allPlayersAnswered, room.code, room.round_index)).closed)
    );
  }

  async function state(db, room, player, time) {
    const quiz = JSON.parse(room.quiz);
    const active = room.status === 'active';
    const finished = room.status === 'finished';
    const closed = await roundClosed(db, room, time);
    const current = quiz.questions[room.round_index];
    const scoredRounds = finished || closed ? room.round_index + 1 : room.round_index;
    const players = await db.all(listPlayers, active ? room.round_index : -1, scoredRounds, room.code);
    const selected = active ? await db.get(getAnswer, player.id, room.round_index) : null;
    const choices = finished
      ? new Map((await db.all(listAnswers, player.id)).map(row => [row.round_index, row.option_id]))
      : null;

    return {
      code: room.code,
      mode: room.mode,
      status: room.status,
      quiz: quizSummary(quiz),
      you: { id: player.id, isHost: Boolean(player.is_host), selectedOptionId: selected?.option_id ?? null },
      players: players.map(row => ({
        id: row.id,
        name: row.name,
        score: row.score,
        hasAnswered: Boolean(row.has_answered),
      })),
      serverTime: time,
      deadlineAt: room.deadline_at === null ? null : Number(room.deadline_at),
      question: active ? publicQuestion(current, room.round_index) : null,
      roundClosed: closed,
      reveal: closed ? { correctOptionId: current.correctOptionId, explanation: current.explanation } : null,
      result: choices && {
        score: players.find(row => row.id === player.id).score,
        maxScore: quiz.questions.length,
        answeredCount: choices.size,
      },
      review: choices && quiz.questions.map((item, index) => ({
        ...publicQuestion(item, index),
        correctOptionId: item.correctOptionId,
        explanation: item.explanation,
        selectedOptionId: choices.get(index) ?? null,
      })),
    };
  }

  async function issueGuest(db, code, { name, profileToken }, isHost) {
    const token = randomBytes(32).toString('base64url');
    const id = randomUUID();
    await db.run(addPlayer, id, code, name.trim(), Number(isHost), tokenHash(token));
    if (profileToken) {
      const profile = await db.get(getProfile, tokenHash(profileToken));
      if (!profile) fail(401, 'A valid profile token is required.');
      if (!await db.run(linkProfile, id, code, profile.id)) {
        fail(409, 'This profile is already in the room.');
      }
    }
    const room = await state(db, await db.get(getRoom, code), { id, is_host: isHost }, now());
    return { token, room };
  }

  function roomAction(code, token, action) {
    return database.transaction(action ? 'write' : 'read', async db => {
      const player = token && await db.get(getPlayer, code, tokenHash(token));
      if (!player) fail(401, 'A valid player token for this room is required.');
      const before = await db.get(getRoom + db.rowLock, code);
      const time = now();
      await action?.(db, before, player, time);
      return state(db, action ? await db.get(getRoom, code) : before, player, time);
    });
  }

  function currentQuestion(room, questionId) {
    if (room.status !== 'active') fail(409, 'There is no active round.');
    const quiz = JSON.parse(room.quiz);
    const current = quiz.questions[room.round_index];
    if (questionId !== current.id) fail(409, 'This request is for a different round.');
    return { quiz, current };
  }

  return {
    async createProfile(name) {
      const profile = { id: randomUUID(), name: name.trim() };
      const token = randomBytes(32).toString('base64url');
      await database.transaction('write', db => db.run(addProfile, profile.id, profile.name, tokenHash(token)));
      return { profile, token };
    },
    async leaderboard(quizIds) {
      if (!quizIds.length) return [];
      const slots = quizIds.map(() => '?').join(', ');
      return database.transaction('read', db => db.all(rankPlayers(slots), ...quizIds));
    },
    createRoom(quiz, player) {
      if (!quiz) fail(404, 'Quiz not found.');
      return database.transaction('write', async db => {
        for (let attempt = 0; attempt < 10; attempt++) {
          const code = Array.from({ length: 6 }, () => roomAlphabet[randomInt(roomAlphabet.length)]).join('');
          if (await db.run(addRoom, code, player.mode, JSON.stringify(quiz))) {
            return issueGuest(db, code, player, true);
          }
        }
        fail(503, 'Could not create a room. Try again.');
      });
    },
    join(code, player) {
      return database.transaction('write', async db => {
        const room = await db.get(getRoom + db.rowLock, code);
        if (!room) fail(404, 'Room not found.');
        if (room.mode !== 'multiplayer' || room.status !== 'lobby') {
          fail(409, 'This room is closed to new players.');
        }
        if ((await db.get(countPlayers, code)).count >= 8) fail(409, 'This room is full.');
        return issueGuest(db, code, player, false);
      });
    },
    read(code, token) {
      return roomAction(code, token);
    },
    start(code, token) {
      return roomAction(code, token, async (db, room, player, time) => {
        if (!player.is_host) fail(403, 'Only the host can start the quiz.');
        if (room.status !== 'lobby') fail(409, 'The quiz has already started.');
        if (room.mode === 'multiplayer' && (await db.get(countPlayers, code)).count < 2) {
          fail(409, 'At least two players are required.');
        }
        await db.run(startRound, 0, time + roundDuration, code);
      });
    },
    answer(code, token, { questionId, optionId }) {
      return roomAction(code, token, async (db, room, player, time) => {
        const { current } = currentQuestion(room, questionId);
        const previous = await db.get(getAnswer, player.id, room.round_index);
        if (previous?.option_id === optionId) return;
        if (previous) fail(409, 'Your answer has already been submitted.');
        if (await roundClosed(db, room, time)) fail(409, 'The round has closed.');
        if (!current.options.some(option => option.id === optionId)) fail(400, 'Invalid option.');
        await db.run(addAnswer, player.id, room.round_index, optionId, Number(optionId === current.correctOptionId));
      });
    },
    advance(code, token, questionId) {
      return roomAction(code, token, async (db, room, player, time) => {
        if (!player.is_host) fail(403, 'Only the host can advance the quiz.');
        const { quiz } = currentQuestion(room, questionId);
        if (!await roundClosed(db, room, time)) fail(409, 'The round is still open.');
        const next = room.round_index + 1;
        if (next === quiz.questions.length) {
          await db.run(finishRoom, code);
          await db.run(recordBestScores, quiz.id, code);
          return;
        }
        await db.run(startRound, next, time + roundDuration, code);
      });
    },
  };
}
