// Reconcile the database against saved publisher rows and verify the app's eligibility rules.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openDatabase, paths } from '../src/config.mjs';
import { approvedPool } from '../../backend/src/content.js';
import { readReviews, reviewId } from './check_school_keys.mjs';

const reviews = readReviews();
const originals = new Map();
for (const publisher of ['learninsta', 'ncertprep', 'neetcoaching']) {
  for (const line of readFileSync(paths.cache + '/' + publisher + '/collection.jsonl', 'utf8')
    .trim()
    .split('\n')) {
    const chapter = JSON.parse(line);
    for (const item of chapter.questions) {
      const key = JSON.stringify([chapter.url, item.key, item.prompt]);
      originals.set(key, { item, chapter });
    }
  }
}
const { database, target } = await openDatabase();
try {
  const result = await database.transaction('read', async (db) => {
    const rows = await db.all(`SELECT q.*,s.class_level AS grade,s.publisher,c.url AS chapter_url,
      c.source_id AS chapter_source,t.subject_id AS topic_subject FROM questions q
      JOIN sources s ON s.id=q.source_id LEFT JOIN chapters c ON q.chapter_id=c.id
      LEFT JOIN topics t ON q.topic_id=t.id WHERE s.license='Quiz app publisher agreement' AND s.class_level IS NOT NULL AND q.status='approved'`);
    const distribution = new Map(),
      chapters = new Set(),
      sources = new Set(),
      unique = new Set();
    let independent = 0;
    for (const row of rows) {
      const key = row.origin_key.slice(row.origin_key.lastIndexOf('/') + 1);
      const original = originals.get(JSON.stringify([row.chapter_url, key, row.prompt]));
      assert.ok(original, 'Missing source row for ' + row.id);
      assert.deepEqual(JSON.parse(row.options), original.item.options, row.id);
      assert.equal(row.answer, original.item.answer, row.id);
      assert.equal(row.grade, original.chapter.grade, row.id);
      assert.equal(row.chapter_source, row.source_id, row.id);
      assert.equal(row.topic_subject, row.subject_id, row.id);
      assert.ok(row.locator && row.explanation && row.verification, row.id);
      const review = JSON.parse(row.verification);
      if (review.blindAnswerAgreed) {
        const independentReview = reviews.get(reviewId(original.item));
        assert.equal(independentReview.answer, row.answer, row.id);
        assert.equal(independentReview.explanation.trim(), row.explanation, row.id);
        independent++;
      } else {
        assert.equal(original.item.explanation.trim(), row.explanation, row.id);
      }
      assert.equal(row.paper_year, original.item.year ?? null, row.id);
      assert.equal(row.paper, original.item.paper ?? null, row.id);
      unique.add(row.wording_hash);
      chapters.add(row.chapter_id);
      sources.add(row.source_id);
      distribution.set(row.grade, 1 + (distribution.get(row.grade) ?? 0));
    }
    assert.equal(unique.size, rows.length);
    const eligible = await db.get(`SELECT COUNT(*) AS total ${approvedPool} AND source_id IN
      (SELECT id FROM sources WHERE license='Quiz app publisher agreement' AND class_level IS NOT NULL)`);
    assert.equal(Number(eligible.total), rows.length);
    return {
      target,
      newPlayable: rows.length,
      allPlayable: Number((await db.get('SELECT COUNT(*) AS total ' + approvedPool)).total),
      sources: sources.size,
      chapters: chapters.size,
      byGrade: Object.fromEntries(distribution),
      independent,
      publisherExplained: rows.length - independent,
      unrated: rows.filter((q) => !q.difficulty).length,
    };
  });
  console.log(JSON.stringify(result, null, 2));
} finally {
  await database.close();
}
