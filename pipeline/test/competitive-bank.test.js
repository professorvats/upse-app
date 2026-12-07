import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDatabase } from '../../backend/src/database.js';
import { seedStarter } from '../../backend/src/content.js';
import { prepare, writeBank } from '../imports/competitive-bank.mjs';
import { curatedQuiz } from '../../backend/src/library.js';

const page = { course: 'commerce', topic: 'Bookkeeping', base: 'https://www.examveda.com/commerce/' };
const item = {
  key: '1',
  url: page.base + 'question-1/',
  prompt: 'Which statement shows the assets and liabilities of a business?',
  options: ['Balance sheet', 'Purchase invoice', 'Cash receipt', 'Sales ledger'],
  answer: 0,
  explanation: 'The balance sheet reports assets and liabilities as of a specified date.',
};

test('a competitive import replaces held records without republishing them or duplicating earlier questions', async (t) => {
  const database = createDatabase({ filename: ':memory:' });
  t.after(() => database.close());
  await database.init(seedStarter);
  const first = prepare(page, item, 'examveda');
  const duplicate = prepare(page, { ...item, key: '2', context: 'Prior examination' }, 'examveda');
  const next = prepare(
    page,
    { ...item, key: '3', prompt: 'Which statement gives a snapshot of a company’s financial position?' },
    'examveda',
  );
  const buckets = new Map([['commerce', [first, duplicate, next]]]);
  const load = () => database.transaction('write', (db) => writeBank(db, buckets, 1));
  assert.equal((await load()).added, 1);
  assert.equal((await load()).added, 0);
  await database.transaction('write', (db) =>
    db.run("UPDATE questions SET status='draft' WHERE id=?", first.id),
  );
  assert.equal((await load()).total, 1);
  const quiz = await database.transaction('read', (db) => curatedQuiz(db, { subjectId: 'commerce' }, 1));
  assert.equal(quiz.questions[0].id, next.id);
  assert.equal(quiz.questions[0].source.url, item.url);
  assert.equal(quiz.questions[0].explanation, item.explanation);
  assert.equal(await database.get('SELECT id FROM questions WHERE id=?', duplicate.id), undefined);
});

test('a missing diagram, ambiguous key, or undated current officeholder stays outside the import', () => {
  assert.equal(prepare(page, { ...item, prompt: 'Which value follows from Fig. 2?' }, 'examveda'), undefined);
  assert.equal(
    prepare(
      page,
      { ...item, explanation: 'The correct option is option C because of the reporting date.' },
      'examveda',
    ),
    undefined,
  );
  assert.equal(
    prepare(page, { ...item, prompt: 'Who is the current president of the institution?' }, 'examveda'),
    undefined,
  );
});
