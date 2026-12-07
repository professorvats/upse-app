import { approvedPool } from '../../backend/src/content.js';
import { recordRun } from './runs.mjs';

const difficultyOrder = `CASE difficulty WHEN 'easy' THEN 0 WHEN 'medium' THEN 1 WHEN 'hard' THEN 2 ELSE 3 END`;

/** Approved questions that no quiz uses yet, easiest first, in a stable order. */
const looseQuestions = (db, topic) => db.all(`SELECT id, topic_id ${approvedPool}
    AND source_id <> 'starter-pack' AND topic_id IS NOT NULL ${topic ? 'AND topic_id = ?' : ''}
    AND NOT EXISTS (SELECT 1 FROM quiz_questions qq WHERE qq.question_id = x.id)
  ORDER BY topic_id, ${difficultyOrder}, id`, ...(topic ? [topic] : []));

/**
 * Packs approved questions into fixed sets per topic, so every player of a quiz gets the same
 * questions and scores stay comparable. A quiz already built is never changed: new questions go
 * into new sets, and a leftover too small to be worth playing waits for more.
 */
export async function buildQuizzes(ctx, { topic = null, size = 10, minSize = 5, now = Date.now } = {}) {
  if (!Number.isInteger(size) || !Number.isInteger(minSize) || minSize < 1 || size < minSize || size > 120) {
    throw new Error('Quiz sizes must satisfy 1 ≤ minimum size ≤ size ≤ 120.');
  }
  const startedAt = now();
  return ctx.database.transaction('write', async db => {
    // Serialize builders before assigning set IDs and reading unassigned questions.
    const storedTopics = await db.all('SELECT id, subject_id, title FROM topics ORDER BY id ' + db.rowLock);
    const topics = new Map(storedTopics.map(item => [item.id, item]));
    const ids = new Set((await db.all('SELECT id FROM quizzes')).map(quiz => quiz.id));
    const { lastOrder } = await db.get('SELECT COALESCE(MAX(sort_order), 0) AS "lastOrder" FROM quizzes');
    let sortOrder = Math.max(999, lastOrder);
    const created = [];
    let waiting = 0;
    const groups = Map.groupBy(await looseQuestions(db, topic), question => question.topic_id);
    for (const [topicId, members] of groups) {
      const topicInfo = topics.get(topicId);
      if (!topicInfo) continue;
      let number = 1;
      for (let offset = 0; offset < members.length; offset += size) {
        const questions = members.slice(offset, offset + size).map(question => question.id);
        if (questions.length < minSize) { waiting += questions.length; break; }
        while (ids.has(`${topicId}-set-${number}`)) number += 1;
        created.push({ id: `${topicId}-set-${number}`, title: `${topicInfo.title}: Set ${number}`,
          subjectId: topicInfo.subject_id, topicId, sort_order: ++sortOrder, questions });
        number += 1;
      }
    }
    const time = now();
    for (const quiz of created) {
      await db.run(`INSERT INTO quizzes (id, title, subject_id, topic_id, origin, sort_order, created_at)
        VALUES (?, ?, ?, ?, 'built', ?, ?)`, quiz.id, quiz.title, quiz.subjectId, quiz.topicId, quiz.sort_order, time);
      await db.run(`INSERT INTO quiz_questions (quiz_id, question_id, position) VALUES ${quiz.questions.map(() => '(?, ?, ?)').join(', ')}`,
        ...quiz.questions.flatMap((id, position) => [quiz.id, id, position]));
    }
    await recordRun(db, { stage: 'build', label: topic ?? 'all topics', startedAt, finishedAt: time,
      stats: { quizzes: created.length, questions: created.reduce((sum, quiz) => sum + quiz.questions.length, 0), waiting } });
    return { created, waiting };
  });
}
