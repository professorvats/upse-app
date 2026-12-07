import { readSelection } from './catalog.mjs';

const pairs = rows => Object.fromEntries(rows.map(row => [row.name, Number(row.count)]));
const count = async (db, sql, ...values) => Number((await db.get(sql, ...values)).count);

/** Everything the `status` command prints, from one consistent read. */
export async function bankStatus(database) {
  // A chapter without a topic of its own can only be used when its book has a default topic.
  const withDefault = readSelection().filter(book => book.defaultTopic).map(book => book.id);
  const unmappedFilter = withDefault.length ? `s.id NOT IN (${withDefault.map(() => '?').join(', ')})` : '1 = 1';
  return database.transaction('read', async db => ({
    questions: {
      byStatus: pairs(await db.all('SELECT status AS name, CAST(COUNT(*) AS INTEGER) AS count FROM questions GROUP BY status')),
      nearIdentical: await count(db, "SELECT CAST(COUNT(*) AS INTEGER) AS count FROM questions WHERE near_duplicate_of IS NOT NULL AND status <> 'rejected'"),
      verified: await count(db, `SELECT CAST(COUNT(*) AS INTEGER) AS count FROM questions WHERE verification LIKE '%"agreed":true%'`),
      bySubject: (await db.all(`SELECT s.title, CAST(COUNT(*) AS INTEGER) AS total,
          CAST(SUM(CASE WHEN q.status = 'approved' THEN 1 ELSE 0 END) AS INTEGER) AS approved,
          CAST(SUM(CASE WHEN q.status = 'draft' THEN 1 ELSE 0 END) AS INTEGER) AS draft
        FROM questions q JOIN subjects s ON s.id = q.subject_id GROUP BY s.id, s.title ORDER BY s.sort_order`))
        .map(row => ({ title: row.title, total: Number(row.total), approved: Number(row.approved), draft: Number(row.draft) })),
    },
    textbooks: await count(db, "SELECT CAST(COUNT(*) AS INTEGER) AS count FROM sources WHERE kind = 'textbook'"),
    chapters: {
      byStatus: pairs(await db.all('SELECT status AS name, CAST(COUNT(*) AS INTEGER) AS count FROM chapters GROUP BY status')),
      unmapped: await db.all(`SELECT s.title, s.class_level AS class_level, CAST(COUNT(*) AS INTEGER) AS count
        FROM chapters c JOIN sources s ON s.id = c.source_id
        WHERE c.topic_id IS NULL AND ${unmappedFilter}
        GROUP BY s.id, s.title, s.class_level ORDER BY s.class_level, s.title`, ...withDefault),
    },
    quizzes: {
      // A quiz is playable when every one of its questions is approved.
      playable: await count(db, `SELECT CAST(COUNT(*) AS INTEGER) AS count FROM (
        SELECT q.id FROM quizzes q JOIN quiz_questions qq ON qq.quiz_id = q.id JOIN questions x ON x.id = qq.question_id
        WHERE x.status = 'approved'
        GROUP BY q.id HAVING CAST(COUNT(*) AS INTEGER) = (SELECT CAST(COUNT(*) AS INTEGER) FROM quiz_questions WHERE quiz_id = q.id)
      ) AS playable`),
      byOrigin: pairs(await db.all('SELECT origin AS name, CAST(COUNT(*) AS INTEGER) AS count FROM quizzes GROUP BY origin')),
    },
    runs: await db.all('SELECT stage, label, stats, started_at FROM pipeline_runs ORDER BY started_at DESC LIMIT 5'),
  }));
}

export function formatStatus(status) {
  const { questions: q, chapters, quizzes } = status;
  const total = Object.values(q.byStatus).reduce((sum, count) => sum + count, 0);
  const lines = [`Questions: ${total} in the bank`];
  for (const [name, count] of Object.entries(q.byStatus)) lines.push(`  ${name}: ${count}`);
  lines.push(`  verified by a blind second opinion: ${q.verified}`, `  flagged as near-identical to another question (allowed; for review): ${q.nearIdentical}`);
  if (q.bySubject.length) {
    lines.push('By subject:');
    for (const row of q.bySubject) lines.push(`  ${row.title.padEnd(16)} ${String(row.total).padStart(6)}   approved ${String(row.approved).padStart(6)}   draft ${String(row.draft).padStart(6)}`);
  }
  lines.push(`Textbooks: ${status.textbooks}`, `Chapters: ` + Object.entries(chapters.byStatus).map(([name, count]) => `${count} ${name}`).join(', '));
  if (chapters.unmapped.length) {
    lines.push('Chapters still waiting for a topic:');
    for (const row of chapters.unmapped) lines.push(`  Class ${row.class_level} ${row.title}: ${Number(row.count)}`);
  }
  const originOrder = ['starter', 'built', 'manual'];
  const byOrigin = Object.entries(quizzes.byOrigin).sort(([a], [b]) => originOrder.indexOf(a) - originOrder.indexOf(b));
  const every = byOrigin.reduce((sum, [, count]) => sum + count, 0);
  // A quiz whose banked question was later rejected stays in the table but leaves play.
  lines.push(`Quizzes: ${quizzes.playable} playable of ${every} (` + byOrigin.map(([name, count]) => `${count} ${name}`).join(', ') + ')');
  if (status.runs.length) {
    lines.push('Recent runs:');
    for (const run of status.runs) {
      lines.push(`  ${new Date(Number(run.started_at)).toISOString().replace('T', ' ').slice(0, 16)}  ${run.stage.padEnd(7)} ${run.label}: ${run.stats}`);
    }
  }
  return lines.join('\n');
}
