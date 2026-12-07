import { reuseAllowed } from '../../backend/src/content.js';
import { readTaxonomy } from './catalog.mjs';
import { recordRun } from './runs.mjs';

const difficultyOrder = `CASE difficulty WHEN 'easy' THEN 0 WHEN 'medium' THEN 1 WHEN 'hard' THEN 2 ELSE 3 END`;

/** Approved questions that no quiz uses yet, easiest first, in a stable order. */
const looseQuestions = (db, topic) => db.all(`SELECT id, topic_id FROM questions
  WHERE status = 'approved' AND source_id <> 'starter-pack' AND ${reuseAllowed('questions')} AND topic_id IS NOT NULL ${topic ? 'AND topic_id = ?' : ''}
    AND EXISTS (SELECT 1 FROM topics t WHERE t.id = questions.topic_id AND t.subject_id = questions.subject_id)
    AND NOT EXISTS (SELECT 1 FROM quiz_questions qq WHERE qq.question_id = questions.id)
  ORDER BY topic_id, ${difficultyOrder}, id`, ...(topic ? [topic] : []));

/**
 * Packs approved questions into fixed sets per topic, so every player of a quiz gets the same
 * questions and scores stay comparable. A quiz already built is never changed: new questions go
 * into new sets, and a leftover too small to be worth playing waits for more.
 */
export async function buildQuizzes(ctx, { topic = null, size = 10, minSize = 5, now = Date.now } = {}) {
  const startedAt = now();
  const taxonomy = readTaxonomy();
  const titleOf = new Map(taxonomy.topics.map(item => [item.id, item.title]));
  const subjectOf = new Map(taxonomy.topics.map(item => [item.id, item.subjectId]));
  const existing = await ctx.database.transaction('read', async db => ({
    ids: new Set((await db.all('SELECT id FROM quizzes')).map(quiz => quiz.id)),
    questions: await looseQuestions(db, topic),
    lastOrder: Math.max(999, ...(await db.all('SELECT sort_order FROM quizzes')).map(quiz => quiz.sort_order)),
  }));
  const created = [];
  let waiting = 0;
  for (const [topicId, members] of Map.groupBy(existing.questions, question => question.topic_id)) {
    const sets = [];
    for (let offset = 0; offset < members.length; offset += size) sets.push(members.slice(offset, offset + size));
    if (sets.at(-1).length < minSize) { waiting += sets.pop().length; }
    for (let number = 1, made = 0; made < sets.length; number++) {
      const id = `${topicId}-set-${number}`;
      if (existing.ids.has(id)) continue;
      made += 1;
      created.push({ id, title: `${titleOf.get(topicId)}: Set ${number}`, subjectId: subjectOf.get(topicId), topicId,
        sort_order: ++existing.lastOrder, questions: sets[made - 1].map(question => question.id) });
    }
  }
  const time = now();
  await ctx.database.transaction('write', async db => {
    for (const quiz of created) {
      await db.run(`INSERT INTO quizzes (id, title, subject_id, topic_id, origin, sort_order, created_at)
        VALUES (?, ?, ?, ?, 'built', ?, ?)`, quiz.id, quiz.title, quiz.subjectId, quiz.topicId, quiz.sort_order, time);
      await db.run(`INSERT INTO quiz_questions (quiz_id, question_id, position) VALUES ${quiz.questions.map(() => '(?, ?, ?)').join(', ')}`,
        ...quiz.questions.flatMap((id, position) => [quiz.id, id, position]));
    }
    await recordRun(db, { stage: 'build', label: topic ?? 'all topics', startedAt, finishedAt: time,
      stats: { quizzes: created.length, questions: created.reduce((sum, quiz) => sum + quiz.questions.length, 0), waiting } });
  });
  return { created, waiting };
}
