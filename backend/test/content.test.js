import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import pg from 'pg';
import { buildApp } from '../src/app.js';
import { createDatabase } from '../src/database.js';
import { seedStarter } from '../src/content.js';
import { fingerprint } from '../src/wording.js';

const pgOnly = { skip: process.env.TEST_DATABASE_URL ? false : 'Set TEST_DATABASE_URL to a development database.' };

// A connection for each engine, set up like the hosted and local deployments: SQLite in a file,
// or a throwaway PostgreSQL schema.
async function openOptions(t, engine) {
  if (engine === 'SQLite') {
    const directory = mkdtempSync(join(tmpdir(), 'upsc-bank-'));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    return { filename: join(directory, 'bank.sqlite') };
  }
  const admin = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
  await admin.connect();
  const schema = 'bank_' + randomUUID().replaceAll('-', '');
  await admin.query('CREATE SCHEMA ' + schema);
  const url = new URL(process.env.TEST_DATABASE_URL);
  url.searchParams.set('options', '-c search_path=' + schema);
  t.after(async () => { try { await admin.query('DROP SCHEMA ' + schema + ' CASCADE'); } finally { await admin.end(); } });
  return { databaseUrl: url.href };
}

const insertQuestion = (db, values) => db.run(`INSERT INTO questions (id, wording_hash, answer_hash, context, prompt, options,
  answer, explanation, subject_id, topic_id, difficulty, tags, source_id, chapter_id, origin, origin_key, status, locator,
  excerpt, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, ...values);

function generated(id, question, { topic, subject, originKey, status = 'approved', source = 'ncert-test' }) {
  const { context = '', prompt, options, answer, explanation } = question;
  const { wordingHash, answerHash } = fingerprint({ context, prompt, options, answer });
  // Values in the column order of insertQuestion.
  return [id, wordingHash, answerHash, context, prompt, JSON.stringify(options), answer, explanation, subject, topic,
    null, '[]', source, null, 'generated', originKey, status, null, null, 1, 1];
}

for (const engine of ['SQLite', 'PostgreSQL']) {
  test(engine + ' refuses a repeated question wording in the database itself', engine === 'PostgreSQL' ? pgOnly : {}, async t => {
    const database = createDatabase({ ...await openOptions(t, engine), onError() {} });
    t.after(() => database.close());
    await database.init(seedStarter);
    const repeated = error => /UNIQUE constraint failed|duplicate key value violates unique constraint/.test(error.message);
    const add = values => database.transaction('write', db => insertQuestion(db, values));
    const item = { topic: 'constitution', subject: 'polity', originKey: 'again', source: 'starter-pack' };
    const prompt = 'Which part of the Constitution contains Fundamental Rights?';

    // Typed again, with other capitalisation and the options in another order.
    await assert.rejects(add(generated('copy-exact', { prompt: prompt.toUpperCase() + ' ',
      options: ['Part IV', 'Part III', 'Part II', 'Part I'], answer: 1, explanation: 'x' }, item)), repeated);
    // The same stem and the same answer, with different distractors.
    await assert.rejects(add(generated('copy-distractors', { prompt,
      options: ['Part III', 'Part V', 'Part VI', 'Part VII'], answer: 0, explanation: 'x' }, item)), repeated);
    // The same question asked in a different way is a new question.
    await add(generated('paraphrase', { prompt: 'Under which Part of the Constitution do the Fundamental Rights appear?',
      options: ['Part II', 'Part III', 'Part IV', 'Part V'], answer: 1, explanation: 'x' }, { ...item, originKey: 'reworded' }));
    await assert.rejects(add(generated('other-item', { prompt: 'Under which Part of the Constitution do the Fundamental Rights appear?',
      options: ['Part V', 'Part IV', 'Part III', 'Part II'], answer: 2, explanation: 'x' }, item)), repeated);

    // Only the paraphrase joined the starter question it rephrases.
    const rows = await database.transaction('read', db => db.all(
      "SELECT id FROM questions WHERE prompt LIKE '%Fundamental Rights%' ORDER BY id"));
    assert.deepEqual(rows.map(row => row.id), ['paraphrase', 'polity-1', 'polity-3']);
  });
}

for (const engine of ['SQLite', 'PostgreSQL']) {
  test(engine + ' serves bank content, and only quizzes whose every question is approved', engine === 'PostgreSQL' ? pgOnly : {}, async t => {
    const options = await openOptions(t, engine);
    let app = buildApp(options);
    t.after(() => app.close().catch(() => {}));
    async function call(method, path, { body, token, status = 200 } = {}) {
      const response = await app.inject({ method, url: '/api/v1' + path, payload: body,
        headers: token ? { authorization: 'Bearer ' + token } : {} });
      assert.equal(response.statusCode, status, response.body);
      return response.json();
    }
    // A restart, as after a deploy: nothing of the bank is kept in memory.
    const restart = async () => { await app.close(); app = buildApp(options); };
    await call('GET', '/subjects');

    // The pipeline writes while the API is running, through its own connection.
    const pipeline = createDatabase({ ...options, onError() {} });
    t.after(() => pipeline.close().catch(() => {}));
    const temple = { topic: 'temple-architecture', subject: 'art-culture' };
    await pipeline.transaction('write', async db => {
      await db.run("INSERT INTO subjects (id, title, sort_order) VALUES ('art-culture', 'Art & Culture', 7)");
      await db.run("INSERT INTO topics (id, subject_id, title) VALUES ('temple-architecture', 'art-culture', 'Temple Architecture')");
      await db.run(`INSERT INTO sources (id, kind, title, publisher, license, reuse, created_at)
        VALUES ('ncert-test', 'textbook', 'An Introduction to Indian Art', 'NCERT', 'NCERT copyright', 'generate', 1)`);
      await insertQuestion(db, generated('art-1', {
        prompt: 'Which of these is a hallmark of Nagara temple architecture?',
        options: ['Shikhara over the sanctum', 'Gopuram at the entrance', 'Stupa at the centre', 'Flat roof'], answer: 0,
        explanation: 'Nagara temples rise in a shikhara.',
      }, { ...temple, originKey: 'c1-1' }));
      await insertQuestion(db, generated('art-2', {
        context: 'Consider the following statements about a Dravida temple:\n1. It has a vimana.\n2. It has a gopuram.',
        prompt: 'Which of the statements given above is/are correct?',
        options: ['1 only', '2 only', 'Both 1 and 2', 'Neither 1 nor 2'], answer: 2, explanation: 'Dravida temples have both.',
      }, { ...temple, originKey: 'c1-2' }));
      await insertQuestion(db, generated('art-3', {
        prompt: 'Where did the Vesara style develop?', options: ['Deccan', 'Bengal', 'Kerala', 'Kashmir'], answer: 0,
        explanation: 'Vesara is the Deccan style.',
      }, { ...temple, originKey: 'c1-3' }));
      await insertQuestion(db, generated('art-4', {
        prompt: 'Which dynasty built the Sun Temple at Konark?', options: ['Ganga', 'Chola', 'Hoysala', 'Pallava'], answer: 0,
        explanation: 'Built by Narasimhadeva I.',
      }, { ...temple, originKey: 'c1-4', status: 'draft' }));
      await insertQuestion(db, generated('art-broken', {
        prompt: 'Which printed symbol matches the reference?', options: ['m', ' m ', 's', 'g'], answer: 0,
        explanation: 'Source extraction lost the exponent.',
      }, { ...temple, originKey: 'ocr' }));
      for (const [number, questions] of [[1, ['art-1', 'art-2', 'art-4']], [2, ['art-1', 'art-2', 'art-3']], [3, ['art-broken']]]) {
        await db.run(`INSERT INTO quizzes (id, title, subject_id, topic_id, origin, created_at)
          VALUES (?, ?, 'art-culture', 'temple-architecture', 'built', 1)`, 'temple-set-' + number, 'Temple Architecture: Set ' + number);
        for (const [position, question] of questions.entries()) {
          await db.run('INSERT INTO quiz_questions VALUES (?, ?, ?)', 'temple-set-' + number, question, position);
        }
      }
    });
    await restart();

    const firstWarmup = (await call('GET', '/warmup')).question;
    assert.equal(firstWarmup.id, 'art-1');
    assert.deepEqual(Object.keys(firstWarmup).sort(), ['context', 'id', 'options', 'prompt', 'subject', 'subjectId', 'topicId']);
    assert.equal(firstWarmup.subject, 'Art & Culture');
    assert.deepEqual(await call('POST', '/warmup/answer', { body: { questionId: 'art-1', optionId: '2' } }), { correct: false });
    assert.deepEqual(await call('POST', '/warmup/answer', { body: { questionId: 'art-1', optionId: '1' } }),
      { correct: true, explanation: 'Nagara temples rise in a shikhara.' });
    await call('POST', '/warmup/answer', { body: { questionId: 'art-1', optionId: '9' }, status: 400 });
    await call('POST', '/warmup/answer', { body: { questionId: 'art-4', optionId: '1' }, status: 404 });
    await call('POST', '/warmup/answer', { body: { questionId: 'art-broken', optionId: '1' }, status: 404 });
    await call('GET', '/quizzes/temple-set-3', { status: 404 });
    const seen = new Set();
    const openingSubjects = new Set();
    let warmup = firstWarmup;
    do {
      assert.ok(!seen.has(warmup.id));
      if (seen.size < 8) openingSubjects.add(warmup.subjectId);
      seen.add(warmup.id);
      warmup = (await call('GET', '/warmup?after=' + warmup.id)).question;
    } while (warmup.id !== firstWarmup.id);
    assert.equal(openingSubjects.size, 8);
    assert.equal(seen.size, 379);
    assert.ok(!seen.has('art-4'));

    const { subjects } = await call('GET', '/subjects');
    assert.deepEqual(subjects.map(subject => subject.id),
      ['polity', 'geography', 'history', 'economy', 'environment', 'science', 'school-maths', 'art-culture']);
    assert.equal(subjects.at(-1).topicCount, 1);
    const { topics } = await call('GET', '/subjects/art-culture/topics');
    assert.deepEqual(topics, [{ id: 'temple-architecture', subjectId: 'art-culture', title: 'Temple Architecture', quizCount: 1 }]);
    assert.deepEqual((await call('GET', '/topics/temple-architecture/quizzes')).quizzes.map(quiz => quiz.id), ['temple-set-2']);
    const { quizzes } = await call('GET', '/quizzes');
    assert.equal(quizzes.length, 16);
    // The starter quizzes keep their order, and bank content follows them.
    assert.deepEqual(quizzes.slice(0, 8).map(quiz => quiz.id), ['indian-polity', 'indian-geography', 'indian-parliament',
      'weather-and-climate', 'national-movement-basics', 'inflation-and-money', 'ecology-basics', 'human-biology-basics']);
    const summary = {
      id: 'temple-set-2', title: 'Temple Architecture: Set 2', subject: 'Art & Culture', subjectId: 'art-culture',
      topicId: 'temple-architecture', questionCount: 3,
    };
    assert.deepEqual(quizzes.at(-1), summary);
    assert.deepEqual((await call('GET', '/quizzes/temple-set-2')).quiz, summary);
    assert.deepEqual(await call('GET', '/quizzes?limit=2&offset=1&subjectId=polity'), { quizzes: [quizzes[2]], total: 2 });
    assert.deepEqual(await call('GET', '/quizzes?limit=1&offset=2&subjectId=polity'), { quizzes: [], total: 2 });
    assert.deepEqual(await call('GET', '/quizzes?limit=6&search=ARCHITECTURE'), { quizzes: [summary], total: 1 });
    assert.deepEqual(await call('GET', '/topics/temple-architecture/quizzes?limit=1'), { quizzes: [summary], total: 1 });
    await call('GET', '/quizzes?limit=51', { status: 400 });
    await call('GET', '/quizzes?offset=-1', { status: 400 });
    // A quiz that still holds an unapproved question does not exist for players.
    await call('GET', '/quizzes/temple-set-1', { status: 404 });
    await call('POST', '/rooms', { body: { quizId: 'temple-set-1', name: 'Ira', mode: 'solo' }, status: 404 });
    await call('GET', '/leaderboard?subjectId=art-culture');

    const profile = await call('POST', '/profiles', { body: { name: 'Ira' }, status: 201 });
    const { token, room } = await call('POST', '/rooms', {
      body: { quizId: 'temple-set-2', profileToken: profile.token, visibility: 'private', durationHours: 24, mode: 'solo' }, status: 201,
    });
    assert.deepEqual(room.quiz, summary);
    await call('POST', '/rooms/' + room.code + '/start', { token });
    const state = await call('POST', '/rooms/' + room.code + '/answers', {
      token, body: { questionId: 'art-1', optionId: '1', autoAdvance: true },
    });
    // A statement question arrives as one text for clients that show a single prompt.
    assert.equal(state.question.prompt, 'Consider the following statements about a Dravida temple:\n1. It has a vimana.\n' +
      '2. It has a gopuram.\n\nWhich of the statements given above is/are correct?');
    assert.equal(state.question.context, 'Consider the following statements about a Dravida temple:\n1. It has a vimana.\n2. It has a gopuram.');
    assert.equal(state.question.stem, 'Which of the statements given above is/are correct?');
    assert.equal(state.question.correctOptionId, undefined);

    // Once the last question is approved, the other quiz is playable too.
    await pipeline.transaction('write', db => db.run("UPDATE questions SET status = 'approved' WHERE id = 'art-4'"));
    await restart();
    assert.equal((await call('GET', '/quizzes/temple-set-1')).quiz.questionCount, 3);
    assert.equal((await call('GET', '/subjects/art-culture/topics')).topics[0].quizCount, 2);
    assert.equal((await call('GET', '/quizzes')).quizzes.length, 17);
  });
}

for (const engine of ['SQLite', 'PostgreSQL']) {
  test(engine + ' rotates daily practice and reports class and chapter coverage', engine === 'PostgreSQL' ? pgOnly : {}, async t => {
    const options = await openOptions(t, engine);
    const midnight = Date.parse('2026-12-06T18:30:00Z');
    let time = midnight - 1;
    const app = buildApp({ ...options, now: () => time });
    t.after(() => app.close());
    async function get(path, status = 200) {
      const response = await app.inject({ method: 'GET', url: '/api/v1' + path });
      assert.equal(response.statusCode, status, response.body);
      return response.json();
    }

    const before = await get('/daily-practice');
    assert.equal(before.refreshAt, midnight);
    assert.deepEqual(await get('/daily-practice'), before);
    time = midnight;
    const after = await get('/daily-practice');
    assert.equal(after.refreshAt, midnight + 86_400_000);
    assert.notEqual(before.quiz.id, after.quiz.id);

    const db = createDatabase({ ...options, onError() {} });
    t.after(() => db.close());
    await db.transaction('write', async connection => {
      await connection.run(`INSERT INTO sources (id, kind, title, publisher, class_level, subject_id, license, reuse, created_at)
        VALUES ('class-test-source', 'textbook', 'Test textbook', 'NCERT', 8, 'science', 'Original work', 'generate', 1)`);
      await connection.run(`INSERT INTO chapters (id, source_id, number, title, topic_id, updated_at)
        VALUES ('class-test-chapter', 'class-test-source', 1, 'Chapter with questions', 'human-biology', 1),
        ('class-test-empty', 'class-test-source', 2, 'Chapter with no questions', 'human-biology', 1)`);
      await connection.run(`UPDATE questions SET source_id='class-test-source', chapter_id='class-test-chapter',
        origin='generated' WHERE id=(SELECT id FROM questions WHERE subject_id='science' AND id IN
          (SELECT question_id FROM quiz_questions) ORDER BY id LIMIT 1)`);
    });
    const classEight = await get('/quizzes?classLevel=8&limit=10');
    assert.ok(classEight.quizzes.some(quiz => quiz.id === 'class-8-maths'));
    assert.ok(classEight.quizzes.some(quiz => quiz.subjectId === 'science'));
    await get('/quizzes?classLevel=13', 400);

    const coverage = await get('/admin/coverage');
    assert.ok(coverage.chapters.some(chapter => chapter.id === 'class-test-empty'));
    assert.ok(!coverage.questions.some(question => question.chapterId === 'class-test-empty'));
    assert.ok(coverage.questions.some(question => question.chapterId === 'class-test-chapter' &&
      question.classLevel === 8 && question.ready === 1));
    assert.ok(coverage.placements.some(row => row.chapterId === 'class-test-chapter' && row.total === 1));
    assert.ok(coverage.quizzes.some(quiz => quiz.id === 'class-12-maths' && quiz.playable === 1));
    assert.ok(coverage.questions.some(question => question.classLevel === 12 && question.ready > 0));
    assert.ok(!JSON.stringify(coverage).includes('"answer"'));

    const search = await get('/library?search=NCERT+general+science+class+8+chapter+1&limit=10');
    assert.deepEqual(search.applied, { subjectId: 'science', classLevel: '8' });
    assert.equal(search.available, 1);
    assert.equal(search.quizzes.length, 1);
    assert.deepEqual(search.facets.sourceId, [{ value: 'class-test-source', label: 'Test textbook' }]);
    assert.equal(search.facets.chapterId[0].value, 'class-test-chapter');
    const schoolMaths = await get('/library?search=Class+8+maths');
    assert.equal(schoolMaths.quizzes[0].id, 'class-8-maths');
    assert.equal(schoolMaths.available, 18);
    const economy = await get('/library?view=topics&subjectId=economy');
    assert.ok(economy.topics.some(topic => topic.topicId === 'microeconomics'));
    assert.ok(economy.topics.some(topic => topic.topicId === 'public-finance'));
    assert.equal(new Set(economy.topics.map(topic => topic.topicId)).size, economy.topics.length);
    assert.deepEqual(economy.quizzes, []);

    const firstTopics = await get('/library?view=topics&limit=1&subjectId=economy');
    assert.deepEqual(firstTopics.topics, economy.topics.slice(0, 1));
    assert.equal(firstTopics.topicTotal, economy.topics.length);
    assert.equal(firstTopics.available, economy.available);
    assert.equal(firstTopics.next, 1);
    assert.deepEqual(Object.keys(firstTopics.facets).sort(), ['chapterId', 'classLevel', 'subjectId']);
    assert.deepEqual(firstTopics.facets.chapterId, []);
    const secondTopics = await get('/library?view=topics&limit=1&offset=1&subjectId=economy');
    assert.deepEqual(secondTopics.topics, economy.topics.slice(1, 2));
    assert.equal(secondTopics.facets, undefined);
    assert.equal(secondTopics.topicTotal, firstTopics.topicTotal);
    const pastEnd = await get(`/library?view=topics&limit=1&offset=${firstTopics.topicTotal}&subjectId=economy`);
    assert.deepEqual(pastEnd.topics, []);
    assert.equal(pastEnd.next, null);
    const chapters = await get('/library?view=topics&limit=1&classLevel=8&subjectId=science');
    assert.ok(chapters.facets.chapterId.some(option => option.value === 'class-test-chapter'));
    const macro = await get('/library?view=topics&subjectId=economy&classLevel=12&sourceId=ncert-class-12-macroeconomics');
    assert.deepEqual(macro.topics.map(topic => topic.topicId).sort(), ['national-income', 'public-finance']);
    assert.equal(macro.available, 10);

    async function post(path, payload, status) {
      const response = await app.inject({ method: 'POST', url: '/api/v1' + path, payload });
      assert.equal(response.statusCode, status, response.body);
      return response.json();
    }
    const { token } = await post('/profiles', { name: 'Library player' }, 201);
    const pick = {
      scope: { subjectId: 'science', classLevel: '8', sourceId: 'class-test-source', chapterId: 'class-test-chapter' },
      mode: 'solo', visibility: 'private', questionCount: 1, profileToken: token,
    };
    const { room } = await post('/library/curated', pick, 201);
    assert.equal(room.you.attempt, 'playing');
    assert.equal(room.quiz.questionCount, 1);
    assert.equal(room.quiz.subjectId, 'science');
    assert.equal(room.question.subjectId, 'science');
    assert.ok(!JSON.stringify(room.question).includes('correctOptionId'));
    await post('/library/curated', { ...pick, questionCount: 2 }, 409);
    const shared = await post('/library/curated', { ...pick, mode: 'multiplayer', visibility: 'public', questionCount: 0 }, 201);
    assert.equal(shared.room.you.attempt, 'notStarted');
    assert.equal(shared.room.quiz.questionCount, 1);
    const rooms = await get('/rooms/public?pace=self&limit=10');
    assert.ok(rooms.rooms.some(entry => entry.code === shared.room.code));
  });
}
