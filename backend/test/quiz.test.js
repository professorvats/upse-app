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

  const host = await request('POST', '/rooms', {
    body: { quizId: quizzes[0].id, name: ' Asha ', mode: 'multiplayer' }, status: 201,
  });
  assert.equal(host.room.players[0].name, 'Asha');
  const room = '/rooms/' + host.room.code;
  await request('GET', room, { status: 401 });
  await request('POST', room + '/start', { token: host.token, status: 409 });
  const guest = await request('POST', room.toLowerCase() + '/join', { body: { name: 'Ravi' }, status: 201 });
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
  const guestResults = await request('GET', room, { token: guest.token });
  assert.equal(guestResults.review[0].selectedOptionId, '1');
  assert.deepEqual(guestResults.players.map(({ score }) => score), [1, 0]);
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
