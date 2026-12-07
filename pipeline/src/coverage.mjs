import { reuseAllowed } from '../../backend/src/content.js';

// Publication targets by grade. Only approved, subject-consistent rows with known grades
// count towards the target. The source grade describes curriculum placement, not difficulty.
const gradeOf = `CASE WHEN q.source_id='starter-pack' AND q.subject_id='school-maths'
  THEN CAST(SUBSTR(q.topic_id, 7) AS INTEGER) ELSE s.class_level END`;
const targets = [5000, 5000, 5000, 7500, 7500, 10000, 10000];

export async function coverage(database) {
  return database.transaction('read', async db => {
    const rows = await db.all(`SELECT ${gradeOf} AS grade, q.subject_id, q.topic_id, q.status,
        COUNT(*) AS count
      FROM questions q JOIN sources s ON s.id=q.source_id
      JOIN topics t ON t.id=q.topic_id AND t.subject_id=q.subject_id
      WHERE ${gradeOf} BETWEEN 6 AND 12 AND ${reuseAllowed('q')}
      GROUP BY grade, q.subject_id, q.topic_id, q.status
      ORDER BY grade, q.subject_id, q.topic_id, q.status`);
    const grades = targets.map((target, index) => {
      const grade = index + 6;
      const topics = rows.filter(row => Number(row.grade) === grade)
        .map(({ subject_id, topic_id, status, count }) => ({ subjectId: subject_id, topicId: topic_id, status, count: Number(count) }));
      const approved = topics.reduce((sum, row) => sum + (row.status === 'approved' ? row.count : 0), 0);
      return { grade, target, approved, remaining: Math.max(0, target - approved), topics };
    });
    const { count: mismatches } = await db.get(`SELECT COUNT(*) AS count FROM questions q
      JOIN topics t ON t.id=q.topic_id WHERE t.subject_id<>q.subject_id`);
    const { count: unknownGrade } = await db.get(`SELECT COUNT(*) AS count FROM questions q
      JOIN sources s ON s.id=q.source_id WHERE q.status='approved'
      AND (${gradeOf} IS NULL OR ${gradeOf} NOT BETWEEN 6 AND 12) AND ${reuseAllowed('q')}`);
    const { count: excludedRights } = await db.get(`SELECT COUNT(*) AS count FROM questions q
      WHERE q.status='approved' AND NOT ${reuseAllowed('q')}`);
    const books = await db.all(`SELECT s.id AS "sourceId", s.title, s.class_level AS "classLevel",
        CAST(COUNT(q.id) AS INTEGER) AS approved
      FROM sources s LEFT JOIN eligible_questions q ON q.source_id=s.id AND ${reuseAllowed('q')}
        AND EXISTS (SELECT 1 FROM topics t WHERE t.id=q.topic_id AND t.subject_id=q.subject_id)
      WHERE s.kind IN ('textbook', 'exemplar') AND s.class_level BETWEEN 6 AND 12
      GROUP BY s.id, s.title, s.class_level ORDER BY s.class_level, s.title, s.id`);
    return { excludedRights: Number(excludedRights), target: 50000, approved: grades.reduce((sum, grade) => sum + grade.approved, 0),
      mismatches: Number(mismatches), unclassifiedApproved: Number(unknownGrade), grades, books };
  });
}
