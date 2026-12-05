import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { buildApp } from '../src/app.js';

function quizClient(app) {
  return async (method, path, { token, body, status = 200 } = {}) => {
    const headers = token ? { authorization: 'Bearer ' + token } : {};
    const response = await app.inject({ method, url: '/api/v1' + path, headers, payload: body });
    assert.equal(response.statusCode, status, response.body);
    return response.json();
  };
}

test('two players share a timed game, with private answers until scoring and stable retries', async t => {
  let now = 1_000_000;
  const app = buildApp({ now: () => now });
  t.after(() => app.close());
  const request = quizClient(app);
  const { quizzes } = await request('GET', '/quizzes');
  assert.equal(quizzes[0].questionCount, 4);
  assert.equal(quizzes[0].questions, undefined);

  const { profile, token: profileToken } = await request('POST', '/profiles', { body: { name: 'Asha' }, status: 201 });
  const host = await request('POST', '/rooms', {
    body: { quizId: quizzes[0].id, name: ' Asha ', mode: 'multiplayer', profileToken }, status: 201,
  });
  assert.equal(host.room.players[0].name, 'Asha');
  const room = '/rooms/' + host.room.code;
  await request('GET', room, { status: 401 });
  await request('POST', room + '/start', { token: host.token, status: 409 });
  await request('POST', room + '/join', { body: { name: 'Duplicate', profileToken }, status: 409 });
  await request('POST', room + '/join', { body: { name: 'Invalid', profileToken: host.token }, status: 401 });
  const ravi = await request('POST', '/profiles', { body: { name: 'Ravi' }, status: 201 });
  const guest = await request('POST', room.toLowerCase() + '/join', {
    body: { name: 'Ravi', profileToken: ravi.token }, status: 201,
  });
  assert.equal(guest.room.players.length, 2);
  await request('POST', room + '/start', { token: guest.token, status: 403 });

  const active = await request('POST', room + '/start', { token: host.token });
  assert.equal(active.question.id, 'polity-1');
  assert.equal(active.deadlineAt - active.serverTime, 30_000);
  assert.equal(active.question.correctOptionId, undefined);
  assert.equal(active.reveal, null);
  assert.equal(active.review, null);
  await request('POST', room + '/join', { body: { name: 'Late guest' }, status: 409 });
  const first = { questionId: active.question.id, optionId: '3' };
  await request('POST', room + '/advance', { token: host.token, body: { questionId: first.questionId }, status: 409 });
  await request('POST', room + '/answers', { token: host.token, body: first });
  await request('POST', room + '/answers', { token: host.token, body: first });
  await request('POST', room + '/answers', { token: host.token, body: { ...first, optionId: '1' }, status: 409 });
  const waiting = await request('GET', room, { token: guest.token });
  assert.equal(waiting.you.selectedOptionId, null);
  assert.deepEqual(waiting.players.map(({ score, hasAnswered }) => [score, hasAnswered]), [[0, true], [0, false]]);
  assert.equal(waiting.players[0].selectedOptionId, undefined);
  assert.equal(waiting.reveal, null);

  const closed = await request('POST', room + '/answers', { token: guest.token, body: { ...first, optionId: '1' } });
  assert.equal(closed.roundClosed, true);
  assert.equal(closed.reveal.correctOptionId, '3');
  assert.deepEqual(closed.players.map(({ score }) => score), [1, 0]);
  assert.deepEqual((await request('GET', '/leaderboard')).entries, []);
  const firstRound = { questionId: first.questionId };
  await request('POST', room + '/advance', { token: guest.token, body: firstRound, status: 403 });
  let current = await request('POST', room + '/advance', { token: host.token, body: firstRound });
  assert.equal(current.question.number, 2);
  await request('POST', room + '/advance', { token: host.token, body: firstRound, status: 409 });
  await request('POST', room + '/answers', { token: guest.token, body: first, status: 409 });

  while (current.status === 'active') {
    now = current.deadlineAt;
    const questionId = current.question.id;
    await request('POST', room + '/answers', { token: host.token, body: { questionId, optionId: '1' }, status: 409 });
    assert.equal((await request('GET', room, { token: guest.token })).roundClosed, true);
    current = await request('POST', room + '/advance', { token: host.token, body: { questionId } });
  }

  assert.equal(current.status, 'finished');
  assert.equal(current.question, null);
  assert.equal(current.review.length, 4);
  assert.equal(current.review[0].selectedOptionId, '3');
  assert.equal(current.review[1].selectedOptionId, null);
  assert.deepEqual(current.result, { score: 1, maxScore: 4, answeredCount: 1 });
  const guestResults = await request('GET', room, { token: guest.token });
  assert.equal(guestResults.review[0].selectedOptionId, '1');
  assert.deepEqual(guestResults.players.map(({ score }) => score), [1, 0]);
  const { entries } = await request('GET', '/leaderboard?quizId=indian-polity');
  assert.deepEqual(entries, [
    { rank: 1, playerId: profile.id, name: 'Asha', score: 1, quizzesCompleted: 1 },
    { rank: 2, playerId: ravi.profile.id, name: 'Ravi', score: 0, quizzesCompleted: 1 },
  ]);
});

test('solo practice resumes from SQLite after restart', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'upsc-quiz-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const filename = join(directory, 'test.sqlite');
  const initial = buildApp({ filename });

  let session;
  try {
    const request = quizClient(initial);
    await request('POST', '/rooms', {
      body: { quizId: 'indian-geography', name: '   ', mode: 'solo' }, status: 400,
    });
    session = await request('POST', '/rooms', {
      body: { quizId: 'indian-geography', name: 'Ira', mode: 'solo' }, status: 201,
    });
    const room = '/rooms/' + session.room.code;
    await request('POST', room + '/join', { body: { name: 'Guest' }, status: 409 });
    await request('POST', room + '/start', { token: session.token });
    const answer = await request('POST', room + '/answers', {
      token: session.token, body: { questionId: 'geo-1', optionId: '2' },
    });
    assert.equal(answer.roundClosed, true);
  } finally {
    await initial.close();
  }

  const restarted = buildApp({ filename });
  try {
    const request = quizClient(restarted);
    const state = await request('GET', '/rooms/' + session.room.code, { token: session.token });
    assert.equal(state.you.selectedOptionId, '2');
    assert.equal(state.players[0].score, 1);
    assert.equal(state.reveal.correctOptionId, '2');
  } finally {
    await restarted.close();
  }
});

test('subject catalog exposes only playable quiz summaries', async t => {
  const app = buildApp();
  t.after(() => app.close());
  const request = quizClient(app);
  const { subjects } = await request('GET', '/subjects');
  const quizIds = [];
  assert.equal(subjects.length, 6);

  for (const subject of subjects) {
    const { topics } = await request('GET', `/subjects/${subject.id}/topics`);
    assert.equal(topics.length, subject.topicCount);
    for (const topic of topics) {
      const { quizzes } = await request('GET', `/topics/${topic.id}/quizzes`);
      assert.equal(quizzes.length, topic.quizCount);
      assert.ok(quizzes.length > 0);
      for (const summary of quizzes) {
        assert.equal(summary.subjectId, subject.id);
        assert.equal(summary.topicId, topic.id);
        assert.equal(summary.questions, undefined);
        assert.equal(summary.questionCount, 4);
        const { quiz } = await request('GET', `/quizzes/${summary.id}`);
        assert.deepEqual(quiz, summary);
        quizIds.push(quiz.id);
      }
    }
  }

  assert.equal(new Set(quizIds).size, 8);
  await request('GET', '/subjects/unknown/topics', { status: 404 });
  await request('GET', '/topics/unknown/quizzes', { status: 404 });
  await request('GET', '/quizzes/unknown', { status: 404 });
});

test('leaderboard keeps personal bests, supports scopes and ties, and persists after restart', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'upsc-leaderboard-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const filename = join(directory, 'test.sqlite');
  const app = buildApp({ filename });
  const request = quizClient(app);
  let a;
  let b;

  async function play(quizId, choices, profileToken) {
    const session = await request('POST', '/rooms', {
      body: { quizId, mode: 'solo', name: 'Room guest', profileToken },
      status: 201,
    });
    const path = '/rooms/' + session.room.code;
    const token = session.token;
    let room = await request('POST', path + '/start', { token });
    for (const optionId of choices) {
      const { id: questionId } = room.question;
      await request('POST', path + '/answers', { token, body: { questionId, optionId } });
      room = await request('POST', path + '/advance', { token, body: { questionId } });
    }
    assert.equal(room.status, 'finished');
    return room.result.score;
  }

  try {
    a = await request('POST', '/profiles', { body: { name: 'Asha' }, status: 201 });
    b = await request('POST', '/profiles', { body: { name: 'Ravi' }, status: 201 });
    assert.equal(await play('indian-polity', ['3', '1', '1', '1'], a.token), 2);
    assert.equal(await play('indian-polity', ['3', '2', '1', '1'], a.token), 1);
    assert.equal(await play('indian-polity', ['3', '1', '4', '1'], a.token), 3);
    assert.equal(await play('indian-polity', ['3', '1', '4', '1'], b.token), 3);
    assert.equal(await play('indian-geography', ['2', '3', '4', '2'], a.token), 3);
    assert.equal(await play('indian-parliament', ['2', '1', '3', '4']), 4);
    assert.deepEqual((await request('GET', '/leaderboard?topicId=parliament')).entries, []);
    await request('GET', '/leaderboard?subjectId=missing', { status: 404 });
    await request('GET', '/leaderboard?unknown=geography', { status: 400 });
  } finally {
    await app.close();
  }

  const restarted = buildApp({ filename });
  try {
    const read = quizClient(restarted);
    const board = await read('GET', '/leaderboard');
    assert.deepEqual(board.entries, [
      { rank: 1, playerId: a.profile.id, name: 'Asha', score: 6, quizzesCompleted: 2 },
      { rank: 2, playerId: b.profile.id, name: 'Ravi', score: 3, quizzesCompleted: 1 },
    ]);
    const scope = { subjectId: 'polity', topicId: 'constitution' };
    const filtered = await read('GET', '/leaderboard?' + new URLSearchParams(scope));
    assert.deepEqual(filtered.scope, scope);
    assert.deepEqual(filtered.entries.map(({ rank, score }) => [rank, score]), [[1, 3], [1, 3]]);
    const geo = await read('GET', '/leaderboard?subjectId=geography');
    assert.deepEqual(geo.entries.map(({ name, score }) => [name, score]), [['Asha', 3]]);
  } finally {
    await restarted.close();
  }
});
