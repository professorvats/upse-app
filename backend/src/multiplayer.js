import { createHash } from 'node:crypto';
import { quizSummary } from './catalog.js';

export const inviteLifetime = 60 * 60 * 1000;
const presenceLifetime = 60_000;

// Derive practice scores from the room and question so they survive a restart.
export function practiceScore(code, name, questions) {
  let score = 0;
  for (const question of questions) {
    const seed = createHash('sha256').update([code, name, question.id].join('/')).digest();
    const choice = seed[0] % 3 ? question.correctOptionId : question.options[seed[1] % question.options.length].id;
    if (choice === question.correctOptionId) score++;
  }
  return score;
}

// Legacy rooms can include two default opponents.
export const defaultOpponents = ['Riya', 'Arjun'];
export function demoPlayers(room, quiz, scoredRounds, closed, time, duration) {
  return defaultOpponents.map((name, i) => {
    const score = practiceScore(room.code, name, quiz.questions.slice(0, scoredRounds));
    const elapsed = time - (Number(room.deadline_at) - duration);
    return {
      id: 'demo-' + name.toLowerCase(), name, isDemo: true, score,
      hasAnswered: room.status === 'active' && (closed || elapsed >= 2500 + 2200 * i),
    };
  });
}

export function createMatchmaking(database, now, requireProfile) {
  const roomSummary = `
    SELECT r.code, r.quiz, r.status, host.name AS "creatorName",
      (SELECT CAST(COUNT(*) AS INTEGER) FROM players WHERE code = r.code) AS "playerCount"
    FROM rooms r JOIN players host ON host.code = r.code AND host.is_host = 1`;
  const joinable = `r.status IN ('lobby', 'active')
    AND (SELECT COUNT(*) FROM players WHERE code = r.code) < 8`;
  const summaries = rows => rows.map(row => ({ ...row, quiz: quizSummary(JSON.parse(row.quiz)) }));

  return {
    publicRooms: () => database.transaction('read', async db => summaries(await db.all(
      roomSummary + ` JOIN multiplayer_settings m ON m.code = r.code
      WHERE m.public_until > ? AND ` + joinable + ' ORDER BY m.public_until DESC, r.code LIMIT 50', now(),
    ))),
    presence: (token, available) => database.transaction('write', async db => {
      const profile = await requireProfile(db, token);
      if (!available) {
        await db.run('DELETE FROM global_presence WHERE profile_id = ?', profile.id);
        return { invites: [] };
      }
      const time = now();
      await db.run(`INSERT INTO global_presence VALUES (?, ?) ON CONFLICT(profile_id)
        DO UPDATE SET expires_at = excluded.expires_at`, profile.id, time + presenceLifetime);
      const rows = await db.all(roomSummary + ` JOIN room_invites i ON i.code = r.code
        LEFT JOIN challenges c ON c.code=r.code
        WHERE i.profile_id = ? AND i.expires_at > ? AND ((` + joinable + `) OR
          (c.closes_at > ? AND (SELECT COUNT(*) FROM players WHERE code=r.code) < 50))
        AND NOT EXISTS (SELECT 1 FROM room_profiles WHERE code = r.code AND profile_id = i.profile_id)
        ORDER BY i.expires_at DESC, r.code LIMIT 50`, profile.id, time, time);
      return { invites: summaries(rows) };
    }),
  };
}
