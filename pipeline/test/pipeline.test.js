import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { buildApp } from '../../backend/src/app.js';
import { createDatabase } from '../../backend/src/database.js';
import { seedStarter } from '../../backend/src/content.js';
import { syncCatalog } from '../src/sync.mjs';
import { chunkFile, chunksFile, renderChunk } from '../src/extract.mjs';
import { candidateFile, generateChunks, planChunks } from '../src/generate.mjs';
import { createLlm, parseJson } from '../src/llm.mjs';
import { importCandidates, questionId, readCandidates } from '../src/import.mjs';
import { setQuestionStatus } from '../src/review.mjs';
import { buildQuizzes } from '../src/build.mjs';
import { bankStatus, formatStatus } from '../src/status.mjs';
import { verifyQuestions } from '../src/verify.mjs';
import { growBank } from '../src/run.mjs';

const pg = createRequire(new URL('../../backend/package.json', import.meta.url))('pg');
// PostgreSQL tests need a development database; SQLite, the local default, always runs.
const onlyOn = engine => ({ skip: engine === 'PostgreSQL' && !process.env.TEST_DATABASE_URL ? 'Set TEST_DATABASE_URL to a development database.' : false });
const book = 'ncert-class-11-indian-constitution';

// The text of a chapter as the pipeline extracts it. Each sentence is something a question can quote.
const sentences = [
  'The Vice-President of India is the ex officio Chairman of the Rajya Sabha.',
  'The Deputy Chairman of the Rajya Sabha is elected from among its members.',
  'A Money Bill must be introduced only in the Lok Sabha.',
  'The Rajya Sabha has a maximum strength of two hundred and fifty members.',
  'The President nominates twelve members to the Rajya Sabha from the field of literature, science, art and social service.',
  'The Rajya Sabha is a permanent body and is not subject to dissolution.',
  'One-third of the members of the Rajya Sabha retire every second year.',
  'The Lok Sabha is directly elected by the people of India.',
  'The Speaker of the Lok Sabha is elected by its members from among themselves.',
  'The quorum to constitute a sitting of either House is one-tenth of the total membership.',
  'A joint sitting of both Houses is presided over by the Speaker of the Lok Sabha.',
  'The Parliament of India consists of the President and the two Houses.',
];
const text = sentences.join(' ');

const chairman = {
  key: 'q1', context: '', prompt: 'Who chairs the Rajya Sabha by virtue of office?',
  options: ['The President', 'The Vice-President', 'The Prime Minister', 'The Speaker'], answer: 1,
  explanation: 'The Constitution makes the Vice-President the Chairman of the Rajya Sabha by virtue of office.',
  difficulty: 'easy', topic: 'parliament', tags: ['rajya-sabha'], locator: 'p. 4', excerpt: sentences[0],
};
const statements = {
  key: 'q2',
  context: `Consider the following statements:\n1. ${sentences[2]}\n2. ${sentences[3]}`,
  prompt: 'Which of the statements given above is/are correct?',
  options: ['1 only', '2 only', 'Both 1 and 2', 'Neither 1 nor 2'], answer: 2,
  explanation: 'Both statements are correct: a Money Bill starts in the Lok Sabha, and the maximum strength of the Rajya Sabha is 250.',
  difficulty: 'medium', topic: 'parliament', tags: ['money-bill'], locator: 'p. 6', excerpt: sentences[2],
};
const near = { ...chairman, key: 'q6', topic: undefined, prompt: 'Who chairs the Rajya Sabha by virtue of office in India?' };

async function openBank(t, engine) {
  const directory = mkdtempSync(join(tmpdir(), 'qb-pipeline-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  let options = { filename: join(directory, 'bank.sqlite') };
  if (engine === 'PostgreSQL') {
    const admin = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
    await admin.connect();
    const schema = 'pipeline_' + randomUUID().replaceAll('-', '');
    await admin.query('CREATE SCHEMA ' + schema);
    const url = new URL(process.env.TEST_DATABASE_URL);
    url.searchParams.set('options', '-c search_path=' + schema);
    options = { databaseUrl: url.href };
    t.after(async () => { try { await admin.query('DROP SCHEMA ' + schema + ' CASCADE'); } finally { await admin.end(); } });
  }
  const database = createDatabase({ ...options, onError() {} });
  t.after(() => database.close());
  await database.init(seedStarter);
  await syncCatalog(database);
  return { ctx: { database, cache: join(directory, 'cache'), out: join(directory, 'out') }, options };
}

function writeChapter(ctx) {
  const chunk = { index: 1, pages: [3, 6], words: text.split(' ').length, paragraphs: [{ page: 3, text }] };
  for (const path of [chunksFile(ctx, book, 1), chunkFile(ctx, book, 1, 1)]) mkdirSync(dirname(path), { recursive: true });
  writeFileSync(chunksFile(ctx, book, 1), JSON.stringify({ source: book, chapter: 1, title: 'Test chapter', chunks: [chunk] }));
  writeFileSync(chunkFile(ctx, book, 1, 1), renderChunk(chunk, 'Source: test chapter; chunk 1 of 1'));
}

// A stand-in for a model API: it replies to /chat/completions with whatever `respond` works out.
async function startModel(t, respond) {
  const server = http.createServer((request, response) => {
    let body = '';
    request.on('data', chunk => { body += chunk; });
    request.on('end', () => {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ choices: [{ message: { content: '```json\n' + JSON.stringify(respond(JSON.parse(body))) + '\n```' } }] }));
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  return createLlm({ baseUrl: `http://127.0.0.1:${server.address().port}/v1`, apiKey: 'test', model: 'test-model' });
}

for (const engine of ['SQLite', 'PostgreSQL']) {
  test(engine + ': candidates are checked, de-duplicated, loaded as drafts, built into quizzes and served', onlyOn(engine), async t => {
    const { ctx, options } = await openBank(t, engine);
    writeChapter(ctx);
    const file = candidateFile(ctx, book, 1, 1);
    mkdirSync(dirname(file), { recursive: true });
    const save = questions => writeFileSync(file, JSON.stringify({ source: book, chapter: 1, chunk: 1, questions }));
    const run = () => importCandidates(ctx, { files: readCandidates([file]) });

    save([
      chairman,
      statements,
      // Typed again with other capitalisation and the options in another order.
      { ...chairman, key: 'q3', prompt: chairman.prompt.toUpperCase(), options: ['The Speaker', 'The Vice-President', 'The President', 'The Prime Minister'], answer: 1 },
      // The same stem and the same answer, with other distractors.
      { ...chairman, key: 'q4', options: ['The President', 'The Vice-President', 'The Deputy Chairman', 'The Attorney General'] },
      // Evidence that the chapter does not contain.
      { ...chairman, key: 'q5', excerpt: 'The Prime Minister presides over the Rajya Sabha.' },
      near,
      { ...chairman, key: 'q7', options: ['All of the above', 'The Vice-President', 'The Prime Minister', 'The Speaker'] },
      { ...chairman, key: 'q8', topic: 'climate' },
    ]);
    const first = await run();
    assert.equal(first.candidates, 8);
    assert.equal(first.inserted, 3);
    assert.deepEqual(first.duplicates, { 'duplicate-wording': 1, 'duplicate-answer': 1 });
    assert.deepEqual(first.invalid, { 'excerpt-not-in-source': 1, 'option-all-or-none': 1, 'topic-not-allowed': 1 });
    assert.equal(first.nearIdentical, 1);

    // Importing the same file again changes nothing.
    const again = await run();
    assert.equal(again.inserted + again.revised, 0);
    assert.equal(again.unchanged, 3);

    // A corrected explanation revises that question in place, under the same id.
    save([{ ...chairman, explanation: 'The Vice-President chairs the Rajya Sabha by virtue of office, as the Constitution provides.' }, statements, near]);
    assert.equal((await run()).revised, 1);

    // Nothing new is playable before approval.
    let status = await bankStatus(ctx.database);
    assert.deepEqual(status.questions.byStatus, { approved: 246, draft: 3 });
    assert.equal(status.quizzes.playable, 15);
    assert.equal(await setQuestionStatus(ctx.database, { status: 'approved', source: book }), 3);

    const built = await buildQuizzes(ctx, { size: 2, minSize: 1 });
    assert.deepEqual(built.created.map(quiz => [quiz.id, quiz.questions.length]), [['constitution-set-1', 1], ['parliament-set-1', 2]]);
    // Building again adds nothing, and leaves the existing quizzes untouched.
    assert.deepEqual((await buildQuizzes(ctx, { size: 2, minSize: 1 })).created, []);

    // The API serves what the bank holds.
    let app = buildApp(options);
    t.after(() => app.close().catch(() => {}));
    const call = async (method, path, { body, token, status = 200 } = {}) => {
      const response = await app.inject({ method, url: '/api/v1' + path, payload: body, headers: token ? { authorization: 'Bearer ' + token } : {} });
      assert.equal(response.statusCode, status, response.body);
      return response.json();
    };
    const { quizzes } = await call('GET', '/quizzes');
    assert.equal(quizzes.length, 17);
    assert.deepEqual(quizzes.slice(-2).map(quiz => [quiz.id, quiz.title, quiz.subjectId, quiz.topicId, quiz.questionCount]), [
      ['constitution-set-1', 'Constitution: Set 1', 'polity', 'constitution', 1],
      ['parliament-set-1', 'Parliament: Set 1', 'polity', 'parliament', 2],
    ]);
    assert.deepEqual((await call('GET', '/subjects/polity/topics')).topics.map(topic => [topic.id, topic.quizCount]),
      [['constitution', 2], ['parliament', 2]]);
    const profile = await call('POST', '/profiles', { body: { name: 'Ira' }, status: 201 });
    const { token, room } = await call('POST', '/rooms', {
      body: { quizId: 'parliament-set-1', profileToken: profile.token, visibility: 'private', durationHours: 24, mode: 'solo' }, status: 201,
    });
    assert.equal(room.quiz.questionCount, 2);
    await call('POST', `/rooms/${room.code}/start`, { token });
    const state = await call('POST', `/rooms/${room.code}/answers`, { token, body: { questionId: questionId(book, 'ch01-1/q1'), optionId: '2', autoAdvance: true } });
    assert.equal(state.question.id, questionId(book, 'ch01-1/q2'));
    assert.equal(state.question.context, statements.context);
    assert.equal(state.question.prompt, statements.context + '\n\n' + statements.prompt);

    // A question rejected in review takes its quiz out of play.
    await setQuestionStatus(ctx.database, { status: 'rejected', ids: [questionId(book, 'ch01-1/q2')], note: 'Key is wrong.' });
    await app.close();
    app = buildApp(options);
    await call('GET', '/quizzes/parliament-set-1', { status: 404 });
    await call('POST', '/rooms', { body: { quizId: 'parliament-set-1', name: 'Ira', mode: 'solo' }, status: 404 });
    assert.equal((await call('GET', '/quizzes')).quizzes.length, 16);

    status = await bankStatus(ctx.database);
    assert.deepEqual(status.questions.byStatus, { approved: 378, rejected: 1 });
    assert.equal(status.quizzes.playable, 16);
    assert.equal(status.runs.filter(run => run.stage === 'import').length, 3);
    const report = formatStatus(status);
    assert.match(report, /Questions: 379 in the bank/);
    assert.match(report, /Quizzes: 16 playable of 17 \(15 starter, 2 built\)/);
  });
}

test('a model writes candidates from a chunk, and answers drafts blind', async t => {
  const { ctx } = await openBank(t, 'SQLite');
  writeChapter(ctx);
  // The chapter counts as extracted, so the planner offers its chunk.
  await ctx.database.transaction('write', db => db.run("UPDATE chapters SET status = 'extracted' WHERE id = ?", `${book}-ch01`));

  const llm = await startModel(t, request => {
    const checking = request.messages[0].content.includes('independently classify');
    if (checking) return { answer: 1, confidence: 'high', subjectId: 'polity' };
    // The "model" quotes the first sentence of the source text it was given as its evidence.
    const excerpt = /The Vice-President of India[^.]*\./.exec(request.messages.at(-1).content)?.[0];
    return { questions: [{
      context: '', prompt: 'Who presides over the Rajya Sabha by virtue of office?',
      options: ['The President', 'The Vice-President', 'The Prime Minister', 'The Speaker'], answer: 1,
      explanation: 'The Vice-President is the ex officio Chairman of the Rajya Sabha.',
      difficulty: 'easy', topic: 'parliament', tags: ['rajya-sabha'], locator: 'p. 3', excerpt,
    }] };
  });

  const plan = await planChunks(ctx);
  assert.deepEqual(plan.tasks.map(task => [task.source, task.chapter, task.chunk, task.count]), [[book, 1, 1, 3]]);
  assert.match(plan.tasks[0].topics, /^constitution — Constitution \(Polity\); /);
  assert.equal(plan.tasks[0].defaultTopic, 'constitution');

  const generated = await generateChunks(ctx, { tasks: plan.tasks, llm });
  assert.deepEqual(generated, { written: 1, failures: [] });
  const file = candidateFile(ctx, book, 1, 1);
  const saved = JSON.parse(readFileSync(file, 'utf8'));
  assert.deepEqual([saved.producer, saved.model, saved.questions[0].key, saved.questions[0].excerpt], ['llm', 'test-model', 'q1', sentences[0]]);
  // The chunk now has its file, so it is not asked for again.
  assert.equal((await planChunks(ctx)).tasks.length, 0);

  const outcome = await importCandidates(ctx, { files: readCandidates([file]) });
  assert.deepEqual([outcome.inserted, outcome.rejected.length], [1, 0]);
  const verified = await verifyQuestions(ctx, { llm });
  assert.equal(verified.checked, 1);
  const id = questionId(book, 'ch01-1/q1');
  const row = await ctx.database.transaction('read', db => db.get('SELECT verification FROM questions WHERE id = ?', id));
  assert.deepEqual(JSON.parse(row.verification), { method: 'blind-answer', model: 'test-model', answer: 1, agreed: true, subjectId: 'polity', subjectAgreed: true, confidence: 'high', at: JSON.parse(row.verification).at });
  // Only the question whose key the blind answer confirmed goes through.
  assert.equal(await setQuestionStatus(ctx.database, { status: 'approved', verifiedOnly: true }), 1);
  assert.deepEqual((await bankStatus(ctx.database)).runs.map(run => run.stage), ['verify', 'import', 'generate']);
});

test('a model reply is read even when fenced, and a reply that is not JSON is reported', () => {
  assert.deepEqual(parseJson('{"questions": []}'), { questions: [] });
  assert.deepEqual(parseJson('```json\n{"answer": 2}\n```'), { answer: 2 });
  assert.throws(() => parseJson('Sorry, I cannot help with that.'), /did not return JSON/);
  // With no provider configured, a DeepSeek key alone is enough; without it there is nothing to call.
  assert.throws(() => createLlm({ apiKey: undefined }), /LLM_API_KEY/);
  const deepSeek = createLlm({ apiKey: 'test' });
  assert.deepEqual([deepSeek.model, Boolean(process.env.LLM_BASE_URL || process.env.LLM_MODEL)], ['deepseek-chat', false]);
  assert.equal(createLlm({ apiKey: 'test', baseUrl: 'http://127.0.0.1:9/v1', model: 'other' }).model, 'other');
});

test('OpenCode requests identify the pipeline and give each one-turn conversation a session ID', async () => {
  const sessions = [];
  const model = createLlm({ apiKey: 'fixture', model: 'hy4-flash', baseUrl: 'https://opencode.ai/inference/go/v1',
    async fetchImpl(url, options) {
      assert.equal(url, 'https://opencode.ai/inference/go/v1/chat/completions');
      assert.equal(options.headers['user-agent'], 'QuizBattle-Content-Pipeline/1.0');
      assert.match(options.headers['x-opencode-session'], /^[0-9a-f-]{36}$/);
      assert.deepEqual(JSON.parse(options.body).thinking, { type: 'disabled' });
      sessions.push(options.headers['x-opencode-session']);
      return Response.json({ choices: [{ message: { content: '{"ok":true}' } }] });
    },
  });
  for (let request = 0; request < 2; request++) assert.deepEqual(await model.json([]), { ok: true });
  assert.notEqual(sessions[0], sessions[1]);
});

test('an automated batch resumes, publishes grounded verified drafts and keeps failed checks out', async t => {
  const { ctx } = await openBank(t, 'SQLite');
  writeChapter(ctx);
  await ctx.database.transaction('write', db => db.run("UPDATE chapters SET status = 'extracted' WHERE id = ?", `${book}-ch01`));
  let generated = 0;
  const llm = await startModel(t, () => {
    generated++;
    return { questions: [
      chairman, statements, { ...near, key: 'unsupported', excerpt: 'This sentence was never in the source.' },
    ] };
  });
  const verifier = await startModel(t, () => ({ answer: 1, subjectId: 'polity', confidence: 'high' }));
  const options = { scope: { sources: [book] }, llm, verifier, chapterLimit: 0, concurrency: 1 };
  const staged = await growBank(ctx, options);
  assert.equal(staged.imported.inserted, 2);
  assert.equal(staged.imported.invalid['excerpt-not-in-source'], 1);
  assert.equal(staged.built, null);
  const resumed = await growBank(ctx, { ...options, publish: true });
  assert.equal(generated, 1);
  assert.equal(resumed.verified.checked, 0);
  assert.equal(resumed.built.approved, 1);
  const status = key => ctx.database.get('SELECT status FROM questions WHERE id = ?', questionId(book, `ch01-1/${key}`));
  assert.equal((await status('q1')).status, 'approved');
  assert.equal((await status('q2')).status, 'draft');
  assert.equal(await status('unsupported'), undefined);
});
