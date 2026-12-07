import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDatabase } from '../../backend/src/database.js';
import { seedStarter } from '../../backend/src/content.js';
import { curatedQuiz } from '../../backend/src/library.js';
import { publicQuestion } from '../../backend/src/quizzes.js';
import { groundwaterQuestions, importWebQuestions, triviaQuestions } from '../src/web-import.mjs';

const answerPage = `<!-- <table class="tableblue"><caption>(2) Retired question.</caption></table> -->
  <table class="tableblue">
    <caption>(1) Pumping removes groundwater from an aquifer.</caption>
    <tbody><tr><td></td><td><span class="true">TRUE</span></td>
      <td><p>Water is extracted when a pump moves it above ground.</p></td></tr></tbody>
  </table>`;
const b64 = value => Buffer.from(value).toString('base64');
const trivia = JSON.stringify({ response_code: 0, results: [{
  type: b64('multiple'), category: b64('Geography'), difficulty: b64('easy'),
  question: b64('On which continent is Kenya located?'), correct_answer: b64('Africa'),
  incorrect_answers: ['Asia', 'Europe', 'South America'].map(b64),
}] });

test('source answer keys and attribution survive import and the playable room payload', async t => {
  const database = createDatabase({ filename: ':memory:' });
  t.after(() => database.close());
  await database.init(seedStarter);
  assert.equal(groundwaterQuestions(answerPage).length, 1);
  assert.equal(triviaQuestions(trivia, 'Geography')[0].options[0], 'Africa');

  const groundwater = 'usgs-groundwater-quiz';
  const geography = 'opentdb-geography';
  const sources = [groundwater, geography];
  const retrieve = async url => url.includes('usgs.gov') ? answerPage : trivia;
  const staged = await importWebQuestions(database, { sources, retrieve });
  assert.deepEqual(staged.map(row => row.drafts), [1, 1]);
  const results = await importWebQuestions(database, { sources, retrieve, publish: true });
  assert.deepEqual(results.map(row => row.approved), [1, 0]);
  const retry = await importWebQuestions(database, { sources: [groundwater], retrieve, publish: true });
  assert.equal(retry[0].skipped, 1);
  const quiz = await database.transaction('read', db => curatedQuiz(db, { sourceId: groundwater }, 1));
  assert.equal(quiz.questions[0].correctOptionId, '1');
  const question = publicQuestion(quiz.questions[0], 0);
  assert.equal(question.source.publisher, 'U.S. Geological Survey');
  assert.deepEqual(question.options.map(option => option.text), ['True', 'False']);
  assert.equal(question.correctOptionId, undefined);
  await assert.rejects(database.transaction('read', db => curatedQuiz(db, { sourceId: geography }, 1)), { statusCode: 409 });
});
