// Compare each playable record with an actual cached occurrence on its publisher's site.
import assert from 'node:assert/strict';
import { openDatabase } from '../src/config.mjs';
import { approvedPool } from '../../backend/src/content.js';
import { fingerprint } from '../../backend/src/wording.js';
import { batchTag, sourceCandidates, target } from './competitive-bank.mjs';

const { database } = await openDatabase();
try {
  const report = await database.transaction('read', async (db) => {
    const rows = await db.all(
      `SELECT x.*,c.url AS chapter_url,c.source_id AS chapter_source,s.class_level AS grade,t.subject_id AS topic_subject
      FROM (SELECT x.* ${approvedPool} AND tags LIKE ?) x
      JOIN chapters c ON c.id=x.chapter_id JOIN sources s ON s.id=x.source_id JOIN topics t ON t.id=x.topic_id`,
      '%' + batchTag + '%',
    );
    const pending = new Map(rows.map((row) => [row.id, row]));
    for (const item of sourceCandidates()) {
      const row = pending.get(item.id);
      if (
        !row ||
        row.locator !== item.url ||
        row.chapter_url !== item.base ||
        row.context !== item.q.context ||
        row.topic_id !== item.topicId
      )
        continue;
      assert.deepEqual(JSON.parse(row.options), item.q.options, row.id);
      for (const field of ['prompt', 'answer', 'explanation'])
        assert.equal(row[field], item.q[field], row.id);
      assert.equal(row.origin_key, item.key, row.id);
      assert.equal(row.paper_year, item.year, row.id);
      assert.equal(row.grade, null, row.id);
      assert.equal(row.chapter_source, row.source_id, row.id);
      assert.equal(row.source_id, item.sourceId, row.id);
      assert.equal(row.subject_id, row.topic_subject, row.id);
      const hashes = fingerprint(item.q);
      assert.equal(hashes.answerHash, row.answer_hash, row.id);
      assert.equal(hashes.wordingHash, row.wording_hash, row.id);
      pending.delete(item.id);
    }
    assert.equal(
      pending.size,
      0,
      'Missing source evidence for ' + [...pending.keys()].slice(0, 4).join(', '),
    );
    assert.equal(new Set(rows.map((row) => row.answer_hash)).size, rows.length);
    assert.equal(rows.length, target, 'Playable expansion must reach the target');
    return {
      playable: rows.length,
      allPlayable: Number((await db.get('SELECT COUNT(*) AS n ' + approvedPool)).n),
      topics: new Set(rows.map((row) => row.topic_id)).size,
      withDifficulty: rows.filter((row) => row.difficulty).length,
      subjects: Object.fromEntries(
        Object.entries(Object.groupBy(rows, (row) => row.subject_id)).map(([subject, items]) => [
          subject,
          items.length,
        ]),
      ),
    };
  });
  console.log(JSON.stringify(report, null, 2));
} finally {
  await database.close();
}
