import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { game } from '../tgcloud/lib/game.js';

function fixture() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(`CREATE TABLE quiz_profiles(id TEXT PRIMARY KEY,telegram TEXT UNIQUE,name TEXT,available_until INTEGER DEFAULT 0);
    CREATE TABLE quiz_rooms(code TEXT PRIMARY KEY,owner TEXT,closes INTEGER,quiz TEXT,state TEXT,revision INTEGER DEFAULT 0);`);
  const db = {
    async get(sql, params = {}) {
      return sqlite.prepare(sql).get(params);
    },
    async all(sql, params = {}) {
      return sqlite.prepare(sql).all(params);
    },
    async run(sql, params = {}) {
      return { rowsAffected: sqlite.prepare(sql).run(params).changes };
    },
  };
  let now = 1000000000;
  return {
    call: (id, path, method = 'GET', body = {}, query = {}) =>
      game(db, { path, method, body, query }, { id }, () => now),
    signIn: (user, body = {}) => game(db, { path: '/session', method: 'POST', body }, user),
    tick(ms) {
      now += ms;
    },
  };
}

test('two signed users play independently, recover on retry, and see matching history and rankings', async () => {
  const { call, tick } = fixture();
  const { quizzes, total } = await call(1, '/quizzes');
  assert.equal(total, 15);
  assert.equal(quizzes[0].questions, undefined);
  const first = await call(1, '/profiles', 'POST', { name: 'Host' });
  assert.deepEqual(await call(1, '/profiles/me'), first);
  const second = await call(2, '/profiles', 'POST', { name: 'Guest' });
  assert.equal((await call(1, '/profiles', 'POST', { name: 'Other' })).token, first.token);
  await call(2, '/global/presence', 'POST', { available: true });
  const { room } = await call(1, '/rooms', 'POST', { visibility: 'private' });
  const path = '/rooms/' + room.code;
  await call(1, path, 'PATCH', { quizId: quizzes[0].id });
  assert.equal((await call(2, '/rooms/public')).rooms.length, 0);
  assert.equal((await call(1, '/profiles/rooms')).rooms[0].code, room.code);
  assert.equal((await call(1, path + '/global-players')).players[0].id, second.token);
  await call(1, path + '/invites', 'POST', { profileId: second.token });
  assert.equal((await call(2, '/global/presence', 'POST', { available: true })).invites[0].code, room.code);
  await assert.rejects(call(2, path, 'GET', { token: first.token }), { status: 401 });
  await call(2, path + '/join', 'POST');
  await assert.rejects(call(2, path + '/close', 'POST', { profileToken: first.token }), { status: 403 });
  await call(1, path, 'PATCH', { visibility: 'public' });
  assert.equal((await call(2, '/rooms/public')).rooms[0].playerCount, 2);
  const [host, guest] = await Promise.all([1, 2].map((i) => call(i, path + '/start', 'POST')));
  assert.deepEqual(host.question, guest.question);
  assert.equal(host.review, null);
  assert.equal(host.question.correctOptionId, undefined);
  await assert.rejects(call(1, path, 'PATCH', { quizId: quizzes[1].id }), { status: 409 });
  const move = { questionId: host.question.id, optionId: host.question.options[0].id };
  const repeats = await Promise.all([1, 1, 2].map((i) => call(i, path + '/answers', 'POST', move)));
  assert.deepEqual(
    repeats.map((r) => r.question.number),
    [2, 2, 2],
  );
  for (const i of [1, 2]) {
    let current = await call(i, path);
    while (current.question) {
      tick(100);
      current = await call(i, path + '/answers', 'POST', {
        questionId: current.question.id,
        optionId: current.question.options[0].id,
      });
    }
    assert.equal(current.result.answeredCount, quizzes[0].questionCount);
    assert.equal(
      current.result.score,
      current.review.filter((q) => q.selectedOptionId === q.correctOptionId).length,
    );
    const history = await call(i, '/profiles/history');
    assert.equal(history.entries[0].score, current.result.score);
    assert.equal(history.next, null);
  }
  assert.equal((await call(1, path)).standings.finished.length, 2);
  assert.equal(
    (await call(1, '/leaderboard', 'GET', {}, { period: 'weekly', subjectId: quizzes[0].subjectId })).entries
      .length,
    2,
  );
  await call(1, path + '/close', 'POST');
  assert.equal((await call(1, '/rooms/public')).rooms.length, 0);
});

test('timed solo, expiration, solo privacy, practice challenge and authenticated launch', async () => {
  const { call, tick } = fixture();
  await assert.rejects(call(0, '/subjects'), { status: 401 });
  for (const i of [1, 2]) await call(i, '/profiles', 'POST', { name: 'Player ' + i });
  const { room } = await call(1, '/practice', 'POST', { questionCount: 10 });
  const path = '/rooms/' + room.code;
  assert.equal(room.quiz.questionCount, 10);
  assert.equal(room.sessionMinutes, 12);
  await assert.rejects(call(2, path + '/join', 'POST'), { status: 403 });
  const running = await call(1, path + '/start', 'POST');
  await assert.rejects(call(1, path + '/advance', 'POST', { questionId: running.question.id }), {
    status: 409,
  });
  tick(720000);
  await assert.rejects(
    call(1, path + '/answers', 'POST', { questionId: running.question.id, optionId: '1' }),
    { status: 409 },
  );
  const finished = await call(1, path + '/advance', 'POST', { questionId: running.question.id });
  assert.equal(finished.review.length, 10);
  assert.equal(finished.result.answeredCount, 0);
  const challenge = await call(1, '/practice', 'POST', { questionCount: 10, practiceOpponents: true });
  assert.equal(challenge.room.players.filter((p) => p.isDemo).length, 2);
  assert.equal(challenge.room.you.attempt, 'playing');
  const warm = await call(2, '/warmup');
  assert.equal(
    typeof (await call(2, '/warmup/answer', 'POST', { questionId: warm.question.id, optionId: '1' })).correct,
    'boolean',
  );
});

test('Telegram sign-in creates one profile using the verified name and preserves later edits', async () => {
  const { call, signIn } = fixture();
  const user = { id: 17, first_name: 'Ananya' };
  const [first, retry] = await Promise.all([signIn(user, { id: 18, name: 'Ignored' }), signIn(user)]);
  assert.deepEqual(first, retry);
  assert.equal(first.profile.name, 'Ananya');
  await call(17, '/profiles/me', 'PATCH', { name: 'Anu' });
  assert.equal((await signIn(user)).profile.name, 'Anu');
  await assert.rejects(signIn({}), { status: 401 });
});

test('Telegram opens a filtered topic as a custom solo quiz or invite-only room', async () => {
  const { call } = fixture();
  const scope = { subjectId: 'economy', classLevel: '12', sourceId: 'ncert-class-12-macroeconomics' };
  const library = await call(1, '/library', 'GET', {}, scope);
  assert.deepEqual(library.topics.map(topic => topic.topicId).sort(), ['national-income', 'public-finance']);
  assert.equal(library.available, 10);
  const page = await call(1, '/library', 'GET', {}, { ...scope, view: 'topics', limit: '1' });
  const next = await call(1, '/library', 'GET', {}, { ...scope, view: 'topics', limit: '1', offset: '1' });
  assert.deepEqual([...page.topics, ...next.topics], library.topics);
  assert.equal(page.next, 1);
  assert.equal(next.next, null);
  assert.equal(next.facets, undefined);
  await call(1, '/profiles', 'POST', { name: 'Host' });
  const request = { scope: { ...scope, topicId: 'public-finance' }, questionCount: 3, visibility: 'private' };
  const solo = await call(1, '/library/curated', 'POST', { ...request, mode: 'solo' });
  assert.equal(solo.room.you.attempt, 'playing');
  assert.equal(solo.room.quiz.questionCount, 3);
  assert.equal(solo.room.question.correctOptionId, undefined);
  const shared = await call(1, '/library/curated', 'POST', { ...request, mode: 'multiplayer', questionCount: 0 });
  assert.equal(shared.room.you.attempt, 'notStarted');
  assert.ok(shared.room.quiz.questionCount >= 3 && shared.room.quiz.questionCount <= 5);
  assert.equal(shared.room.visibility, 'private');
});

test('Polity practice accepts the exact available pool size', async () => {
  const { call } = fixture();
  await call(1, '/profiles', 'POST', { name: 'Host' });
  const quizId = 'indian-polity';
  const { available } = await call(1, '/practice/capacity', 'GET', {}, { quizId });
  assert.ok(available > 4 && available < 120);
  const body = { quizId, mode: 'solo', visibility: 'private', durationHours: 24 };
  const { room } = await call(1, '/rooms', 'POST', { ...body, questionCount: available });
  assert.equal(room.quiz.questionCount, available);
  await assert.rejects(call(1, '/rooms', 'POST', { ...body, questionCount: available + 1 }), { status: 409 });
});
