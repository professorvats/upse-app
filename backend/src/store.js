import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { publicQuestion, quizSummary } from './quizzes.js';

const roomAlphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const roundDuration = 30_000;

function fail(statusCode, message) {
  throw Object.assign(new Error(message), { statusCode });
}

function tokenHash(token) {
  return createHash('sha256').update(token).digest('hex');
}

export function createStore(filename, now) {
  const db = new DatabaseSync(filename, { timeout: 5000 });
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS rooms (
      code TEXT PRIMARY KEY,
      mode TEXT NOT NULL CHECK (mode IN ('solo', 'multiplayer')),
      quiz TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'lobby',
      round_index INTEGER NOT NULL DEFAULT 0,
      deadline_at INTEGER
    ) STRICT;
    CREATE TABLE IF NOT EXISTS players (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL REFERENCES rooms(code),
      name TEXT NOT NULL,
      is_host INTEGER NOT NULL,
      token_hash TEXT NOT NULL UNIQUE
    ) STRICT;
    CREATE INDEX IF NOT EXISTS players_room ON players(code);
    CREATE TABLE IF NOT EXISTS answers (
      player_id TEXT NOT NULL REFERENCES players(id),
      round_index INTEGER NOT NULL,
      option_id TEXT NOT NULL,
      points INTEGER NOT NULL CHECK (points IN (0, 1)),
      PRIMARY KEY (player_id, round_index)
    ) STRICT;
  `);

  const getRoom = db.prepare('SELECT * FROM rooms WHERE code = ?');
  const addRoom = db.prepare('INSERT INTO rooms (code, mode, quiz) VALUES (?, ?, ?) ON CONFLICT(code) DO NOTHING');
  const addPlayer = db.prepare('INSERT INTO players VALUES (?, ?, ?, ?, ?)');
  const getPlayer = db.prepare('SELECT id, is_host FROM players WHERE code = ? AND token_hash = ?');
  const getAnswer = db.prepare('SELECT option_id FROM answers WHERE player_id = ? AND round_index = ?');
  const addAnswer = db.prepare('INSERT INTO answers VALUES (?, ?, ?, ?)');
  const countPlayers = db.prepare('SELECT COUNT(*) AS count FROM players WHERE code = ?');
  const countAnswers = db.prepare(`
    SELECT COUNT(*) AS count FROM answers JOIN players ON player_id = id
    WHERE code = ? AND round_index = ?
  `);
  const listPlayers = db.prepare(`
    SELECT id, name,
      EXISTS (SELECT 1 FROM answers WHERE player_id = id AND round_index = ?) AS has_answered,
      COALESCE((SELECT SUM(points) FROM answers WHERE player_id = id AND round_index < ?), 0) AS score
    FROM players WHERE code = ? ORDER BY score DESC, name COLLATE NOCASE, id
  `);
  const listAnswers = db.prepare('SELECT round_index, option_id FROM answers WHERE player_id = ?');
  const startRound = db.prepare("UPDATE rooms SET status = 'active', round_index = ?, deadline_at = ? WHERE code = ?");
  const finishRoom = db.prepare("UPDATE rooms SET status = 'finished', deadline_at = NULL WHERE code = ?");

  function transaction(operation, mode = 'IMMEDIATE') {
    db.exec(`BEGIN ${mode}`);
    try {
      const result = operation();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function roundClosed(room, time) {
    return room.status === 'active' && (
      time >= room.deadline_at ||
      countAnswers.get(room.code, room.round_index).count === countPlayers.get(room.code).count
    );
  }

  function state(room, player, time) {
    const quiz = JSON.parse(room.quiz);
    const active = room.status === 'active';
    const finished = room.status === 'finished';
    const closed = roundClosed(room, time);
    const current = quiz.questions[room.round_index];
    const scoredRounds = finished || closed ? room.round_index + 1 : room.round_index;
    const players = listPlayers.all(active ? room.round_index : -1, scoredRounds, room.code);
    const selected = active ? getAnswer.get(player.id, room.round_index) : null;
    const choices = finished
      ? new Map(listAnswers.all(player.id).map(row => [row.round_index, row.option_id]))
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
      deadlineAt: room.deadline_at,
      question: active ? publicQuestion(current, room.round_index) : null,
      roundClosed: closed,
      reveal: closed ? { correctOptionId: current.correctOptionId, explanation: current.explanation } : null,
      review: choices && quiz.questions.map((item, index) => ({
        ...publicQuestion(item, index),
        correctOptionId: item.correctOptionId,
        explanation: item.explanation,
        selectedOptionId: choices.get(index) ?? null,
      })),
    };
  }

  function issueGuest(code, name, isHost) {
    const token = randomBytes(32).toString('base64url');
    const id = randomUUID();
    addPlayer.run(id, code, name.trim(), Number(isHost), tokenHash(token));
    return { token, room: state(getRoom.get(code), { id, is_host: isHost }, now()) };
  }

  function roomAction(code, token, action, mode) {
    return transaction(() => {
      const player = token && getPlayer.get(code, tokenHash(token));
      if (!player) fail(401, 'A valid player token for this room is required.');
      const before = getRoom.get(code);
      const time = now();
      action?.(before, player, time);
      return state(action ? getRoom.get(code) : before, player, time);
    }, mode);
  }

  function currentQuestion(room, questionId) {
    if (room.status !== 'active') fail(409, 'There is no active round.');
    const current = JSON.parse(room.quiz).questions[room.round_index];
    if (questionId !== current.id) fail(409, 'This request is for a different round.');
    return current;
  }

  return {
    close: () => db.close(),
    createRoom(quiz, { name, mode }) {
      if (!quiz) fail(404, 'Quiz not found.');
      return transaction(() => {
        for (let attempt = 0; attempt < 10; attempt++) {
          const code = Array.from({ length: 6 }, () => roomAlphabet[randomInt(roomAlphabet.length)]).join('');
          if (addRoom.run(code, mode, JSON.stringify(quiz)).changes) return issueGuest(code, name, true);
        }
        fail(503, 'Could not create a room. Try again.');
      });
    },
    join(code, name) {
      return transaction(() => {
        const room = getRoom.get(code);
        if (!room) fail(404, 'Room not found.');
        if (room.mode !== 'multiplayer' || room.status !== 'lobby') {
          fail(409, 'This room is closed to new players.');
        }
        if (countPlayers.get(code).count >= 8) fail(409, 'This room is full.');
        return issueGuest(code, name, false);
      });
    },
    read(code, token) {
      return roomAction(code, token, undefined, 'DEFERRED');
    },
    start(code, token) {
      return roomAction(code, token, (room, player, time) => {
        if (!player.is_host) fail(403, 'Only the host can start the quiz.');
        if (room.status !== 'lobby') fail(409, 'The quiz has already started.');
        if (room.mode === 'multiplayer' && countPlayers.get(code).count < 2) {
          fail(409, 'At least two players are required.');
        }
        startRound.run(0, time + roundDuration, code);
      });
    },
    answer(code, token, { questionId, optionId }) {
      return roomAction(code, token, (room, player, time) => {
        const current = currentQuestion(room, questionId);
        const previous = getAnswer.get(player.id, room.round_index);
        if (previous?.option_id === optionId) return;
        if (previous) fail(409, 'Your answer has already been submitted.');
        if (roundClosed(room, time)) fail(409, 'The round has closed.');
        if (!current.options.some(option => option.id === optionId)) fail(400, 'Invalid option.');
        addAnswer.run(player.id, room.round_index, optionId, Number(optionId === current.correctOptionId));
      });
    },
    advance(code, token, questionId) {
      return roomAction(code, token, (room, player, time) => {
        if (!player.is_host) fail(403, 'Only the host can advance the quiz.');
        currentQuestion(room, questionId);
        if (!roundClosed(room, time)) fail(409, 'The round is still open.');
        const next = room.round_index + 1;
        if (next === JSON.parse(room.quiz).questions.length) {
          finishRoom.run(code);
          return;
        }
        startRound.run(next, time + roundDuration, code);
      });
    },
  };
}
