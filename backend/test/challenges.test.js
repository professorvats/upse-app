import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import pg from 'pg';
import { buildApp } from '../src/app.js';

for (const engine of ['SQLite', 'PostgreSQL']) {
  test(engine + ' lets a guest finish independently while the creator waits', {
    skip: engine === 'PostgreSQL' && !process.env.TEST_DATABASE_URL,
  }, async t => {
    let databaseUrl;
    if (engine === 'PostgreSQL') {
      const admin = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
      await admin.connect();
      const schema = 'challenge_' + randomUUID().replaceAll('-', '');
      await admin.query('CREATE SCHEMA ' + schema);
      const url = new URL(process.env.TEST_DATABASE_URL);
      url.searchParams.set('options', '-c search_path=' + schema);
      databaseUrl = url.href;
      t.after(async () => { try { await admin.query('DROP SCHEMA ' + schema + ' CASCADE'); } finally { await admin.end(); } });
    }
    let time = 5000000;
    const app = buildApp({ databaseUrl, now: () => time });
    t.after(() => app.close());
    async function call(method, path, { body, token, status = 200 } = {}) {
      const res = await app.inject({ method, url: '/api/v1' + path, payload: body,
        headers: token ? { authorization: 'Bearer ' + token } : {} });
      assert.equal(res.statusCode, status, res.body);
      return res.json();
    }
    const profile = name => call('POST', '/profiles', { body: { name }, status: 201 });
    const [a, b, c] = await Promise.all(['Ananya', 'Meera', 'Kabir'].map(profile));
    const host = await call('POST', '/rooms', { status: 201, body: { quizId: 'indian-polity',
      profileToken: a.token, visibility: 'private', durationHours: 1 } });
    const path = '/rooms/' + host.room.code;
    const pub = '/rooms/public?pace=self&subjectId=polity';
    assert.deepEqual((await call('GET', pub)).rooms, []);
    await call('PATCH', path, { token: host.token, body: { visibility: 'public' } });
    assert.equal((await call('GET', pub)).rooms[0].code, host.room.code);
    await call('PATCH', '/profiles/me', { body: { name: 'Invalid' }, token: host.token, status: 401 });
    const renamed = await call('PATCH', '/profiles/me', { body: { name: 'Ananya S' }, token: a.token });
    assert.equal(renamed.profile.id, a.profile.id);
    assert.equal((await call('GET', pub)).rooms[0].creatorName, 'Ananya S');
    const online = () => call('POST', '/global/presence', { token: b.token, body: { available: true } });
    await online();
    await call('POST', path + '/invites', { token: host.token, body: { profileId: b.profile.id } });
    assert.equal((await online()).invites[0].code, host.room.code);
    const join = profileToken => call('POST', path+'/join', { status: 201, body: { profileToken } });
    const guest = await join(b.token);
    const start = token => call('POST', path + '/start', { token });
    const results = await Promise.all([start(guest.token), start(guest.token)]);
    assert.equal(results[0].deadlineAt, results[1].deadlineAt);
    const read = token => call('GET', path, { token });
    assert.equal((await read(host.token)).you.attempt, 'notStarted');
    assert.equal((await read(host.token)).question, null);
    assert.equal((await join(b.token)).token, guest.token);
    let room = results[0];
    for (let i=0; i<4; i++) {
      const questionId = room.question.id;
      const body = { questionId, optionId: ['3','1','4','2'][i] };
      await call('POST', path + '/advance', { token: guest.token, body: { questionId }, status: 409 });
      time += 1000;
      const answered = await call('POST', path + '/answers', { token: guest.token, body });
      assert.ok(answered.reveal);
      await call('POST', path + '/answers', { token: guest.token, body });
      room = await call('POST', path + '/advance', { token: guest.token, body: { questionId } });
    }
    assert.equal(room.result.score, 4);
    assert.equal(room.standings.finished.find(r => r.playerId === guest.room.you.id).totalTimeMs, 4000);
    assert.deepEqual(room.standings.notStarted.map(p => p.name), ['Ananya S']);
    assert.deepEqual((await call('GET', '/leaderboard')).entries.map(e => e.name), ['Meera']);
    const listed = (await call('GET', pub)).rooms[0];
    assert.equal(listed.finishedCount, 1);
    assert.equal(listed.topScore, 4);
    const late = await join(c.token);
    assert.equal((await start(late.token)).question.number, 1);
    await call('POST',path+'/close',{token:late.token,status:403});
    await call('POST',path+'/close',{token:host.token});
    await call('POST',path+'/start',{token:host.token,status:409});
    assert.deepEqual((await call('GET',pub)).rooms,[]);
    time+=30000;
    const expired = await read(late.token);
    assert.ok(expired.reveal);
    await call('POST',path+'/answers',{token:late.token,body:{questionId:expired.question.id,optionId:'1'},status:409});
    const next = await call('POST',path+'/advance',{token:late.token,body:{questionId:expired.question.id}});
    assert.equal(next.question.number,2);

    let fast = next;
    for (let i = 1; i < 4; i++) {
      time += 3000;
      const body = { questionId: fast.question.id, optionId: ['3', '1', '4', '2'][i], autoAdvance: true };
      const send = () => call('POST', path + '/answers', { token: late.token, body });
      const replies = await Promise.all([send(), send()]);
      fast = replies[0];
      assert.deepEqual(replies[1], fast);
      assert.equal(fast.feedback.questionId, body.questionId);
      assert.equal(fast.feedback.correctOptionId, body.optionId);
      if (i < 3) assert.equal(fast.question.number, i + 2);
    }
    assert.equal(fast.you.attempt, 'finished');
    assert.deepEqual(fast.result, { score: 3, maxScore: 4, answeredCount: 3 });
  });
}
