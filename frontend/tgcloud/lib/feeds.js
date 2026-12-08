import { page } from './catalog.js';

const members = "json_each(r.state,'$.players')";
const summary = "json_extract(r.state,'$.summary')";

export async function history(db, id, query) {
  const { limit, offset } = page(query, 100);
  const rows = await db.all(
    `SELECT code,${summary} AS quiz, p.value->>'$.finished' AS finishedAt, p.value->>'$.score' AS score
    FROM quiz_rooms r, ${members} p WHERE p.value->>'$.id'=:id AND p.value->>'$.finished' IS NOT NULL
    ORDER BY finishedAt DESC,code LIMIT :limit OFFSET :offset`,
    { ':id': id, ':limit': limit + 1, ':offset': offset },
  );
  return {
    entries: rows.slice(0, limit).map((r) => ({ ...r, quiz: JSON.parse(r.quiz) })),
    next: rows.length > limit ? offset + limit : null,
  };
}

export async function leaderboard(db, query, now) {
  const paged = query.limit !== undefined || query.offset !== undefined;
  const { limit, offset } = page(query);
  const since = query.period ? now - (query.period === 'weekly' ? 7 : 30) * 86400000 : 0;
  const rows = await db.all(
    `WITH best AS (
    SELECT p.value->>'$.id' AS id, MAX(p.value->>'$.score') AS score
    FROM quiz_rooms r, ${members} p WHERE p.value->>'$.finished' >= :since
    AND (:subject='' OR r.state->>'$.summary.subjectId'=:subject)
    AND (:topic='' OR r.state->>'$.summary.topicId'=:topic)
    AND (:quiz='' OR r.state->>'$.summary.id'=:quiz)
    GROUP BY p.value->>'$.id',r.state->>'$.summary.id'
  ), totals AS (SELECT id,SUM(score) score,COUNT(*) quizzesCompleted FROM best GROUP BY id)
  SELECT RANK() OVER (ORDER BY score DESC) AS rank,id AS playerId,name,score,quizzesCompleted
  FROM totals JOIN quiz_profiles USING(id) ORDER BY score DESC, lower(name),id LIMIT :limit OFFSET :offset`,
    {
      ':since': since,
      ':limit': paged ? limit + 1 : limit,
      ':offset': offset,
      ':subject': query.subjectId ?? '',
      ':topic': query.topicId ?? '',
      ':quiz': query.quizId ?? '',
    },
  );
  return paged ? { entries: rows.slice(0, limit), next: rows.length > limit ? offset + limit : null } : { entries: rows };
}

export async function listRooms(db, id, query, now, created) {
  const { limit, offset } = page(query);
  const home = query.feed === 'home';
  const rows = await db.all(
    `SELECT r.code,r.closes AS closesAt,${summary} AS quiz, r.owner=:id AS owned,
    r.state->>'$.players[0].name' AS creatorName, COUNT(*) AS playerCount,
    SUM(p.value->>'$.attempt'='finished') AS finishedCount, SUM(p.value->>'$.attempt'='playing') AS playingCount,
    MAX(CASE WHEN p.value->>'$.attempt'='finished' THEN p.value->>'$.score' END) AS topScore
    FROM quiz_rooms r, ${members} p WHERE r.closes>:now AND r.state->>'$.mode'='multiplayer'
    AND (:subject='' OR r.state->>'$.summary.subjectId'=:subject) AND (:quiz='' OR r.state->>'$.summary.id'=:quiz)
    GROUP BY r.code HAVING CASE WHEN :created THEN owned ELSE
      r.state->>'$.summary.id'<>'' AND (r.state->>'$.visibility'='public' OR (:home AND MAX(p.value->>'$.id'=:id)))
      AND NOT MAX(p.value->>'$.id'=:id AND p.value->>'$.attempt'='finished')
      AND ((:home AND MAX(p.value->>'$.id'=:id)) OR (playerCount<50 AND finishedCount<playerCount)) END
    ORDER BY CASE WHEN :home THEN owned ELSE 0 END DESC,
      CASE WHEN :home THEN r.state->>'$.created' ELSE playerCount END DESC,closesAt,r.code LIMIT :limit OFFSET :offset`,
    {
      ':id': id,
      ':now': now,
      ':created': Number(created),
      ':home': Number(home),
      ':subject': query.subjectId ?? '',
      ':quiz': query.quizId ?? '',
      ':limit': limit,
      ':offset': offset,
    },
  );
  return { rooms: rows.map((r) => ({ ...r, quiz: JSON.parse(r.quiz) })) };
}

export async function presence(db, id, available, now) {
  await db.run('UPDATE quiz_profiles SET available_until=:until WHERE id=:id', {
    ':until': available ? now + 60000 : 0,
    ':id': id,
  });
  if (!available) return { invites: [] };
  const rows = await db.all(
    `SELECT code,${summary} AS quiz,r.state->>'$.players[0].name' AS creatorName FROM quiz_rooms r,
    json_each(r.state,'$.invites') i WHERE closes>:now AND i.value->>'$.id'=:id AND i.value->>'$.until'>:now
    AND json_array_length(r.state,'$.players')<50 ORDER BY i.value->>'$.until' DESC LIMIT 50`,
    { ':now': now, ':id': id },
  );
  return { invites: rows.map((r) => ({ ...r, quiz: JSON.parse(r.quiz) })) };
}
