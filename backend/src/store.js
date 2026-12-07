import { profileLookup } from './accounts.js';
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { practiceNames, practiceId } from './demo-leaderboard.js';
import { createMatchmaking, defaultOpponents, demoPlayers, inviteLifetime } from './multiplayer.js';
import { admitChallenge, challengeCapacity, challengeState, listChallenges, playChallenge, unselectedQuiz } from './challenges.js';
import { quizSummary } from './catalog.js';
import { loadQuiz, timedQuiz } from './content.js';
import { curatedQuiz } from './library.js';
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
  const getRoom = `SELECT rooms.*,
    (SELECT demos FROM multiplayer_settings WHERE code = rooms.code) AS demos,
    (SELECT public_until FROM multiplayer_settings WHERE code = rooms.code) AS public_until,
    (SELECT revealed_round FROM multiplayer_settings WHERE code = rooms.code) AS revealed_round
    FROM rooms WHERE code = ?`;
  const addRoom = 'INSERT INTO rooms (code, mode, quiz) VALUES (?, ?, ?) ON CONFLICT(code) DO NOTHING';
  const addPlayer = 'INSERT INTO players VALUES (?, ?, ?, ?, ?)';
  const getPlayer = `SELECT id, is_host FROM players WHERE code = ? AND (token_hash = ?
    OR id = (SELECT player_id FROM player_session_tokens WHERE token_hash = ?))`;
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
  const rankPlayers = (quizIdList, timed) => `
    WITH totals AS (
      SELECT profile_id AS "playerId", CAST(SUM(points) AS INTEGER) AS score,
        CAST(COUNT(*) AS INTEGER) AS "quizzesCompleted"
      FROM ${timed ? `(
        SELECT rp.profile_id, c.quiz_id,
          MAX(COALESCE((SELECT SUM(points) FROM answers WHERE player_id=a.player_id), 0)) AS points
        FROM attempts a JOIN room_profiles rp ON rp.player_id=a.player_id
        JOIN challenges c ON c.code=rp.code
        WHERE a.finished_at>=? AND c.quiz_id IN (${quizIdList})
        GROUP BY rp.profile_id,c.quiz_id
      ) AS period_bests` : `quiz_bests WHERE quiz_id IN (${quizIdList})`}
      GROUP BY profile_id
    )
    SELECT CAST(RANK() OVER (ORDER BY score DESC) AS INTEGER) AS rank, "playerId", name, score, "quizzesCompleted"
    FROM totals JOIN profiles ON profiles.id = totals."playerId"
    ORDER BY score DESC, LOWER(name), "playerId"
    LIMIT 50
  `;

  async function loadRoom(db, code) {
    return db.get(getRoom + (db.rowLock ? db.rowLock + ' OF rooms' : ''), code);
  }

  async function roundClosed(db, room, time) {
    return room.status === 'active' && (
      room.revealed_round === room.round_index || time >= room.deadline_at ||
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

    const roster = players.map(row => ({
      id: row.id, name: row.name, score: row.score, isDemo: false, hasAnswered: Boolean(row.has_answered),
    }));
    if (room.demos) {
      roster.push(...demoPlayers(room, quiz, scoredRounds, closed, time, roundDuration));
      roster.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    }

    return {
      code: room.code,
      visibility: Number(room.public_until) > time ? 'public' : 'private',
      mode: room.mode,
      status: room.status,
      quiz: quizSummary(quiz),
      you: { id: player.id, isHost: Boolean(player.is_host), selectedOptionId: selected?.option_id ?? null },
      players: roster,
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
      const profile = await db.get(profileLookup, tokenHash(profileToken), tokenHash(profileToken), Date.now());
      if (!profile) fail(401, 'A valid profile token is required.');
      if (!await db.run(linkProfile, id, code, profile.id)) {
        fail(409, 'This profile is already in the room.');
      }
    }
    const room = await state(db, await db.get(getRoom, code), { id, is_host: isHost }, now());
    return { token, room };
  }

  function roomAction(code, token, action, challengeAction, body) {
    return database.transaction(action ? 'write' : 'read', async db => {
      const player = token && await db.get(getPlayer, code, tokenHash(token), tokenHash(token));
      if (!player) fail(401, 'A valid player token for this room is required.');
      const before = await loadRoom(db, code);
      const time = now();
      if (before.status === 'challenge') {
        if (challengeAction) await playChallenge(db, before, player, time, challengeAction, body);
        return challengeState(db, before, player, time);
      }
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

  async function requireProfile(db, token) {
    const profile = token && await db.get(profileLookup, tokenHash(token), tokenHash(token), Date.now());
    if (!profile) fail(401, 'A valid profile token is required.');
    return profile;
  }

  function hostInvites(code, token, mode, action) {
    return database.transaction(mode, async db => {
      const player = token && await db.get(getPlayer, code, tokenHash(token), tokenHash(token));
      if (!player) fail(401, 'A valid room token is required.');
      if (!player.is_host) fail(403, 'Only the host can invite global players.');
      const room = await loadRoom(db, code);
      if (room.mode !== 'multiplayer' || room.status === 'finished') fail(409, 'Invitations are closed.');
      if (room.status === 'challenge') {
        const settings = await db.get('SELECT closes_at FROM challenges WHERE code=?', code);
        if (now() >= Number(settings.closes_at)) fail(409, 'Invitations are closed.');
      }
      return action(db, room);
    });
  }

  return {
    ...createMatchmaking(database, now, requireProfile),
    globalPlayers(code, token) {
      return hostInvites(code, token, 'read', async (db, room) => {
        const time = now();
        const online = await db.all(`
        SELECT p.id, p.name, EXISTS (SELECT 1 FROM room_invites i WHERE i.profile_id = p.id
          AND i.code = ? AND i.expires_at > ?) AS invited
        FROM global_presence g JOIN profiles p ON p.id = g.profile_id
        WHERE g.expires_at > ? AND NOT EXISTS
          (SELECT 1 FROM room_profiles rp WHERE rp.code = ? AND rp.profile_id = p.id)
        ORDER BY g.expires_at DESC, p.id LIMIT 50`, code, time, time, code);
        const players = online.map(row => ({ ...row, invited: Boolean(row.invited) }));
        if (room.status !== 'challenge') return players;
        const { demos } = await db.get('SELECT demos FROM challenges WHERE code=?', code);
        const requests = await db.all('SELECT demo_id, joins_at FROM practice_invites WHERE code=?', code);
        const hasDefaultOpponents = Boolean(demos && JSON.parse(room.quiz).id);
        return players.concat(practiceNames.map(name => {
          const id = practiceId(name);
          const request = requests.find(row => row.demo_id === id);
          const legacy = hasDefaultOpponents && defaultOpponents.includes(name);
          return { id, name, isDemo: true, invited: Boolean(request), joined: legacy || Boolean(request && time >= Number(request.joins_at)) };
        }));
      });
    },
    invite(code, token, profileId) {
      return hostInvites(code, token, 'write', async (db, room) => {
        const time = now();
        if ((await db.get(countPlayers, code)).count >= (room.status === 'challenge' ? challengeCapacity : 8)) fail(409, 'This room is full.');
        if (practiceNames.some(name => practiceId(name) === profileId)) {
          if (room.status !== 'challenge') fail(409, 'Practice invitations require a self-paced room.');
          const joinsAt = time + 3000;
          const started = await db.get(`SELECT 1 FROM attempts a JOIN players p ON p.id=a.player_id
            WHERE p.code=? AND (a.deadline_at IS NOT NULL OR a.finished_at IS NOT NULL) LIMIT 1`, code);
          await db.run(`INSERT INTO practice_invites (code, demo_id, joins_at, starts_at) VALUES (?,?,?,?)
            ON CONFLICT (code, demo_id) DO NOTHING`, code, profileId, joinsAt, started ? joinsAt : null);
          return { invited: true };
        }
        const online = await db.get(`SELECT 1 FROM global_presence WHERE profile_id = ? AND expires_at > ?
          AND NOT EXISTS (SELECT 1 FROM room_profiles WHERE profile_id = ? AND code = ?)`,
          profileId, time, profileId, code);
        if (!online) fail(409, 'Player is unavailable.');
        await db.run(`INSERT INTO room_invites VALUES (?, ?, ?) ON CONFLICT(profile_id, code)
          DO UPDATE SET expires_at = excluded.expires_at`, profileId, code, time + inviteLifetime);
        return { invited: true };
      });
    },
    renameProfile(token, name) {
      return database.transaction('write', async db => {
        const profile = await requireProfile(db, token);
        const displayName = name.trim();
        await db.run('UPDATE profiles SET name = ? WHERE id = ?', displayName, profile.id);
        await db.run(`UPDATE players SET name = ? WHERE id IN (
          SELECT player_id FROM room_profiles WHERE profile_id = ?
        )`, displayName, profile.id);
        return { id: profile.id, name: displayName };
      });
    },
    async createProfile(name) {
      const profile = { id: randomUUID(), name: name.trim() };
      const token = randomBytes(32).toString('base64url');
      await database.transaction('write', db => db.run(addProfile, profile.id, profile.name, tokenHash(token)));
      return { profile, token };
    },
    async leaderboard(quizIds, since) {
      if (!quizIds.length) return [];
      const timed = since !== undefined;
      const args = timed ? [since, JSON.stringify(quizIds)] : [JSON.stringify(quizIds)];
      return database.transaction('read', db => db.all(rankPlayers(db.jsonTextList, timed), ...args));
    },
    history(token, limit = 100, offset = 0) {
      return database.transaction('read', async db => {
        const profile = await requireProfile(db, token);
        const rows = await db.all(`SELECT rp.code,r.quiz,a.finished_at,
          (SELECT CAST(COALESCE(SUM(points),0) AS INTEGER) FROM answers WHERE player_id=rp.player_id) AS score
          FROM room_profiles rp JOIN rooms r ON r.code=rp.code JOIN attempts a ON a.player_id=rp.player_id
          WHERE rp.profile_id=? AND a.finished_at IS NOT NULL ORDER BY a.finished_at DESC, rp.code LIMIT ? OFFSET ?`, profile.id, limit, offset);
        return rows.map(row => ({ code: row.code, quiz: quizSummary(JSON.parse(row.quiz)), score: row.score, finishedAt: Number(row.finished_at) }));
      });
    },
    createdRooms(filter, token) {
      return database.transaction('read', async db => {
        const profile = await requireProfile(db, token);
        return listChallenges(db, now(), filter, profile.id, true);
      });
    },
    challenges(filter, token) {
      return database.transaction('read', async db => listChallenges(db, now(), filter, token && (await requireProfile(db, token)).id));
    },
    manage(code, token, action, body) {
      return roomAction(code, token, () => fail(409, 'This action requires a self-paced room.'), action, body);
    },
    createRoom(quizId, player, scope) {
      return database.transaction('write', async db => {
        // A self-paced room can open before its quiz is chosen.
        const quiz = scope ? await curatedQuiz(db, scope, player.questionCount)
          : player.sessionMinutes || (player.questionCount !== undefined && (quizId || player.mode === 'solo' || player.practiceOpponents))
          ? await timedQuiz(db, { minutes: player.sessionMinutes, count: player.questionCount, quizId })
          : player.durationHours && quizId === undefined ? unselectedQuiz : await loadQuiz(db, quizId);
        if (!quiz) fail(404, 'Quiz not found.');
        if (player.mode === 'solo' && (player.visibility === 'public' || player.demoPlayers)) {
          fail(400, 'Global invites and demo players require multiplayer.');
        }
        for (let attempt = 0; attempt < 10; attempt++) {
          const code = Array.from({ length: 6 }, () => roomAlphabet[randomInt(roomAlphabet.length)]).join('');
          if (await db.run(addRoom, code, player.mode ?? 'multiplayer', JSON.stringify(quiz))) {
            if (player.durationHours) {
              const time = now();
              await db.run("UPDATE rooms SET status='challenge' WHERE code=?", code);
              await db.run('INSERT INTO challenges VALUES (?,?,?,?,?,?,?)', code, quiz.id, quizSummary(quiz).subjectId ?? '',
                player.visibility, time, time + Math.min(player.durationHours, 24) * 3600000, Number(player.demoPlayers === true));
              if (player.practiceOpponentId) {
                await db.run('INSERT INTO practice_invites (code, demo_id, joins_at) VALUES (?,?,?)',
                  code, player.practiceOpponentId, time);
              }
              return admitChallenge(db, await db.get(getRoom, code), player.profileToken, true, time, tokenHash, player.start);
            }
            if (player.mode === 'multiplayer') {
              await db.run('INSERT INTO multiplayer_settings (code, demos, public_until) VALUES (?, ?, ?)',
                code, Number(player.demoPlayers !== false), player.visibility === 'public' ? now() + inviteLifetime : 0);
            }
            return issueGuest(db, code, player, true);
          }
        }
        fail(503, 'Could not create a room. Try again.');
      });
    },
    join(code, player) {
      return database.transaction('write', async db => {
        const room = await loadRoom(db, code);
        if (!room) fail(404, 'Room not found.');
        if (room.status === 'challenge') return admitChallenge(db, room, player.profileToken, false, now(), tokenHash, player.start);
        if (!player.name) fail(409, 'This code belongs to an earlier live quiz. Start a new room to play at your own pace.');
        if (room.mode !== 'multiplayer' || room.status === 'finished') {
          fail(409, 'This room is closed to new players.');
        }
        if ((await db.get(countPlayers, code)).count >= 8) fail(409, 'This room is full.');
        if (await roundClosed(db, room, now())) {
          // A late arrival must never reopen a revealed question, including in legacy rooms.
          await db.run(`INSERT INTO multiplayer_settings (code, revealed_round) VALUES (?, ?)
            ON CONFLICT(code) DO UPDATE SET revealed_round = excluded.revealed_round`, code, room.round_index);
        }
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
        await db.run(startRound, 0, time + roundDuration, code);
      }, 'start');
    },
    answer(code, token, { questionId, optionId, autoAdvance }) {
      return roomAction(code, token, async (db, room, player, time) => {
        const { current } = currentQuestion(room, questionId);
        const previous = await db.get(getAnswer, player.id, room.round_index);
        if (previous?.option_id === optionId) return;
        if (previous) fail(409, 'Your answer has already been submitted.');
        if (await roundClosed(db, room, time)) fail(409, 'The round has closed.');
        if (!current.options.some(option => option.id === optionId)) fail(400, 'Invalid option.');
        await db.run(addAnswer, player.id, room.round_index, optionId, Number(optionId === current.correctOptionId));
      }, 'answer', { questionId, optionId, autoAdvance });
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
      }, 'advance', { questionId });
    },
  };
}
