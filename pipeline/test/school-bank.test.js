import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase } from '../../backend/src/database.js';
import { seedStarter } from '../../backend/src/content.js';
import { libraryPage, curatedQuiz } from '../../backend/src/library.js';
import { buildQuizzes } from '../src/build.mjs';
import { loadSchoolBank, prepareItem } from '../imports/load_school_bank.mjs';

const item = {
  key: '2',
  prompt: 'Which price index starts from the prices paid by consumers?',
  options: ['CPI', 'PPI', 'WPI', 'GDP'],
  answer: 0,
  explanation: '',
};
const chapter = {
  course: 'economics',
  grade: 12,
  subject: 'economy',
  number: 1,
  title: 'Price Indices',
  url: 'https://www.learninsta.com/sample-chapter-1-part-a/',
  index: 'https://www.learninsta.com/sample-index/',
};

test('an answer-key-only item needs a matching independent solution', () => {
  assert.equal(prepareItem(item), null);
  assert.equal(
    prepareItem(item, { answer: 1, explanation: 'A plausible looking but incorrect explanation.' }),
    null,
  );
  const pass = prepareItem(item, {
    answer: 0,
    model: 'test-model',
    explanation: 'The consumer price index tracks the cost of a consumer basket.',
  });
  assert.equal(pass.explanationSource, 'test-model');
  assert.equal(pass.question.answer, 0);
});

test('published answers retain their source and class and can be drawn or built into fixed quizzes', async (t) => {
  const database = createDatabase({ filename: ':memory:' });
  t.after(() => database.close());
  await database.init(seedStarter);
  const collection = [
    [
      'learninsta',
      [
        {
          ...chapter,
          questions: [
            {
              ...item,
              explanation: 'The consumer price index tracks changes in the cost of a consumer basket.',
            },
          ],
        },
      ],
    ],
  ];
  assert.equal((await loadSchoolBank(database, collection, new Map())).added, 1);
  assert.equal((await loadSchoolBank(database, collection, new Map())).duplicate, 1);
  const query = { view: 'topics', classLevel: '12', subjectId: 'economy' };
  const library = await libraryPage(database, [], query);
  const topic = library.topics.find((row) => row.title === 'Price Indices');
  assert.equal(topic.available, 1);
  const quiz = await database.transaction('read', (db) =>
    curatedQuiz(db, { ...query, topicId: topic.topicId }, 1),
  );
  assert.equal(quiz.questions[0].correctOptionId, '1');
  assert.equal(quiz.questions[0].source.publisher, 'Learn Insta');
  assert.equal(quiz.questions[0].source.url, chapter.url);
  const fixed = await buildQuizzes({ database }, { topic: topic.topicId, size: 2, minSize: 1 });
  assert.equal(fixed.created[0].subjectId, 'economy');
});
