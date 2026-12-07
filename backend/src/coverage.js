import { reuseAllowed, playableQuizzes, questionClass } from './content.js';

const dimensions = `q.subject_id AS "subjectId", q.topic_id AS "topicId",
  ${questionClass} AS "classLevel", q.chapter_id AS "chapterId"`;

export function bankCoverage(database) {
  return database.transaction('read', async db => {
    const subjects = await db.all('SELECT id, title FROM subjects ORDER BY title');
    const topics = await db.all('SELECT id, title, subject_id AS "subjectId" FROM topics ORDER BY title');
    const chapters = await db.all(`SELECT c.id, c.title, s.title AS book, c.number,
      COALESCE(t.subject_id, s.subject_id) AS "subjectId", c.topic_id AS "topicId", s.class_level AS "classLevel"
      FROM chapters c JOIN sources s ON s.id=c.source_id LEFT JOIN topics t ON t.id=c.topic_id
      ORDER BY s.title, c.number`);
    const questions = await db.all(`SELECT ${dimensions}, CAST(COUNT(*) AS INTEGER) AS total,
      CAST(COUNT(x.id) AS INTEGER) AS ready,
      CAST(SUM(CASE WHEN q.status='draft' THEN 1 ELSE 0 END) AS INTEGER) AS draft
      FROM questions q JOIN sources s ON s.id=q.source_id
      LEFT JOIN eligible_questions x ON x.id=q.id AND ${reuseAllowed('x')}
        AND (x.topic_id IS NULL OR EXISTS (SELECT 1 FROM topics t WHERE t.id=x.topic_id AND t.subject_id=x.subject_id))
      GROUP BY q.subject_id, q.topic_id, s.class_level, q.chapter_id`);
    const sets = await db.all(`WITH playable AS (${playableQuizzes})
      SELECT k.id, k.title, k.subject_id AS "subjectId", k.topic_id AS "topicId",
        CASE WHEN p.id IS NULL THEN 0 ELSE 1 END AS playable, CAST(COUNT(qq.question_id) AS INTEGER) AS total
      FROM quizzes k LEFT JOIN playable p ON p.id=k.id LEFT JOIN quiz_questions qq ON qq.quiz_id=k.id
      GROUP BY k.id, k.title, k.subject_id, k.topic_id, p.id ORDER BY k.title, k.id`);
    const placements = await db.all(`SELECT k.id AS "quizId", ${dimensions}, CAST(COUNT(*) AS INTEGER) AS total
      FROM quiz_questions qq JOIN quizzes k ON k.id=qq.quiz_id
      JOIN questions q ON q.id=qq.question_id JOIN sources s ON s.id=q.source_id
      GROUP BY k.id, q.subject_id, q.topic_id, s.class_level, q.chapter_id`);
    const placed = new Set(placements.map(row => row.quizId));
    for (const quiz of sets) {
      if (placed.has(quiz.id)) continue;
      const classLevel = quiz.subjectId === 'school-maths' && /^class-(?:[6-9]|1[0-2])$/.test(quiz.topicId)
        ? Number(quiz.topicId.slice(6)) : null;
      placements.push({ quizId: quiz.id, subjectId: quiz.subjectId, topicId: quiz.topicId, classLevel, chapterId: null, total: 0 });
    }
    return { subjects, topics, chapters, questions, quizzes: sets, placements };
  });
}
