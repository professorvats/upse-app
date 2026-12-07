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
    const simulated = await call('POST', '/practice', { body: {
      questionCount: 10, practiceOpponents: true, profileToken: c.token,
    }, status: 201 });
    assert.equal(simulated.room.you.attempt, 'playing');
    assert.equal(simulated.room.visibility, 'private');
    assert.deepEqual(simulated.room.players.filter(player => player.isDemo).map(player => player.name), ['Riya', 'Arjun']);
    await call('POST', '/rooms/' + simulated.room.code + '/close', { token: simulated.token });
    await call('POST', '/practice', { body: {
      questionCount: 10, practiceOpponentId: 'demo-meera', profileToken: c.token,
    }, status: 400 });
    const timedRival = await call('POST', '/practice', { body: {
      questionCount: 10, practiceOpponents: true, practiceOpponentId: 'demo-meera', profileToken: c.token,
    }, status: 201 });
    assert.equal(timedRival.room.you.attempt, 'playing');
    assert.deepEqual(timedRival.room.players.filter(player => player.isDemo).map(player => [player.name, player.attempt]),
      [['Meera', 'playing']]);
    const rivalPath = '/rooms/' + timedRival.room.code;
    time += 100_000;
    const withResult = await call('GET', rivalPath, { token: timedRival.token });
    assert.equal(withResult.players.find(player => player.id === 'demo-meera').attempt, 'finished');
    await call('POST', rivalPath + '/close', { token: timedRival.token });
    const options = await call('GET', '/practice');
    assert.equal(options.paceSeconds, 72);
    assert.ok(options.available >= 120);
    const practice = minutes => call('POST', '/practice', { body: { minutes, profileToken: a.token }, status: 201 });
    await call('POST', '/practice', { body: { minutes: Math.ceil((options.available + 1) * 72 / 60), profileToken: a.token }, status: 409 });
    const timed = await practice(60);
    assert.equal(timed.room.quiz.questionCount, 50);
    const practicePath = '/rooms/' + timed.room.code;
    const started = await call('POST', practicePath + '/start', { token: timed.token });
    assert.equal(started.deadlineAt, time + 3600000);
    time += 90000;
    const second = await call('POST', practicePath + '/answers', { token: timed.token, body: {
      questionId: started.question.id, optionId: '1', autoAdvance: true,
    } });
    assert.notEqual(second.question.id, started.question.id);
    assert.equal(second.deadlineAt, started.deadlineAt);
    assert.equal((await call('GET', practicePath, { token: timed.token })).deadlineAt, started.deadlineAt);
    time = started.deadlineAt + 1;
    const ended = await call('POST', practicePath + '/advance', { token: timed.token, body: { questionId: second.question.id } });
    assert.equal(ended.result.answeredCount, 1);
    assert.equal(new Set(ended.review.map(q => q.id)).size, 50);
    assert.equal((await practice(120)).room.quiz.questionCount, 100);
    for (const questionCount of [0, 10, 40, 80, 120]) {
      const { room } = await call('POST', '/practice', { body: { questionCount, profileToken: a.token }, status: 201 });
      if (questionCount) assert.equal(room.quiz.questionCount, questionCount);
      else assert.ok(room.quiz.questionCount >= 10 && room.quiz.questionCount <= 120);
    }
    await call('POST', '/practice', { body: { questionCount: 121, profileToken: a.token }, status: 400 });
    const { available } = await call('GET', '/practice/capacity?quizId=indian-polity');
    assert.ok(available > 10 && available < 120);
    const polity = { quizId: 'indian-polity', profileToken: a.token, visibility: 'private', durationHours: 24 };
    const fullPolity = await call('POST', '/rooms', { status: 201, body: { ...polity, questionCount: available } });
    assert.equal(fullPolity.room.quiz.questionCount, available);
    await call('POST', '/rooms/' + fullPolity.room.code + '/close', { token: fullPolity.token });
    await call('POST', '/rooms', { status: 409, body: { ...polity, questionCount: available + 1 } });
    await call('POST', '/rooms', { status: 409, body: { quizId: 'indian-geography',
      profileToken: a.token, visibility: 'private', durationHours: 24, questionCount: 120 } });
    const longRoom = await call('POST', '/rooms', { status: 201, body: { quizId: 'class-6-maths',
      profileToken: a.token, visibility: 'private', durationHours: 24, questionCount: 0 } });
    const longPath = '/rooms/' + longRoom.room.code;
    const longGuest = await call('POST', longPath + '/join', { status: 201, body: { profileToken: b.token } });
    const picked = longRoom.room.quiz.questionCount;
    assert.ok(picked >= 5 && picked <= 20);
    assert.equal(longGuest.room.quiz.questionCount, picked);
    const saved = await call('PATCH', longPath, { token: longRoom.token, body: { visibility: 'private', questionCount: 0 } });
    assert.equal(saved.quiz.questionCount, picked);
    const [hostStart, guestStart] = await Promise.all([longRoom, longGuest].map(({ token }) =>
      call('POST', longPath + '/start', { token })));
    assert.equal(hostStart.question.id, guestStart.question.id);
    assert.equal(hostStart.deadlineAt, time + picked * 72000);
    await call('PATCH', longPath, { token: longRoom.token, body: { visibility: 'private', questionCount: 10 }, status: 409 });
    await call('POST', longPath + '/close', { token: longRoom.token });
    const solo = await call('POST', '/rooms', { status: 201, body: { mode: 'solo', quizId: 'indian-polity',
      profileToken: a.token, visibility: 'private', durationHours: 24 } });
    assert.equal(solo.room.mode, 'solo');
    const soloPath = '/rooms/' + solo.room.code;
    await call('POST', soloPath + '/join', { status: 403, body: { profileToken: b.token } });
    await call('PATCH', soloPath, { status: 400, token: solo.token, body: { visibility: 'public' } });
    assert.deepEqual((await call('GET', '/profiles/rooms', { token: a.token })).rooms, []);
    const draft = await call('POST', '/rooms', { status: 201, body: { profileToken: a.token, visibility: 'public', durationHours: 24 } });
    const draftPath = '/rooms/' + draft.room.code;
    assert.deepEqual((await call('GET', '/rooms/public?pace=self&feed=home', { token: a.token })).rooms, []);
    assert.equal(draft.room.quiz.id, '');
    assert.equal(draft.room.quiz.questionCount, 0);
    assert.deepEqual((await call('GET', '/rooms/public?pace=self')).rooms, []);
    const earlyGuest = await call('POST', draftPath + '/join', { status: 201, body: { profileToken: b.token } });
    for (const token of [draft.token, earlyGuest.token]) await call('POST', draftPath + '/start', { token, status: 409 });
    const directory = () => call('GET', draftPath + '/global-players', { token: draft.token });
    const demos = (await directory()).players.filter(p => p.isDemo);
    assert.equal(demos.length, 6);
    const riya = demos.find(p => p.name === 'Riya');
    const inviteRiya = () => call('POST', draftPath + '/invites', { token: draft.token, body: { profileId: riya.id } });
    await inviteRiya();
    time += 1500;
    await inviteRiya();
    assert.equal((await directory()).players.find(p => p.id === riya.id).joined, false);
    time += 1500;
    assert.equal((await directory()).players.find(p => p.id === riya.id).joined, true);
    const readRiya = async () => (await call('GET', draftPath, { token: earlyGuest.token })).players.filter(p => p.id === riya.id);
    assert.deepEqual((await readRiya()).map(p => p.attempt), ['notStarted']);
    await call('PATCH', draftPath, { token: draft.token, body: { visibility: 'private', quizId: 'indian-geography' } });
    const reset = await call('PATCH', draftPath, { token: draft.token, body: { visibility: 'private', quizId: '' } });
    assert.equal(reset.quiz.questionCount, 0);
    await call('PATCH', draftPath, { token: draft.token, body: { visibility: 'private', quizId: 'indian-geography' } });
    assert.equal((await call('POST', draftPath + '/start', { token: earlyGuest.token })).quiz.id, 'indian-geography');
    await call('PATCH', draftPath, { token: draft.token, body: { visibility: 'private', quizId: '' }, status: 409 });
    assert.deepEqual((await readRiya()).map(p => p.attempt), ['playing']);
    time += 60000;
    assert.deepEqual((await readRiya()).map(p => p.attempt), ['finished']);
    await call('POST', draftPath + '/close', { token: draft.token });
    const host = await call('POST', '/rooms', { status: 201, body: { quizId: 'indian-polity',
      profileToken: a.token, visibility: 'private', durationHours: 1 } });
    const path = '/rooms/' + host.room.code;
    assert.equal(host.room.players.length, 1);
    const edit = (quizId, token, status = 200) => call('PATCH', path, {
      token, status, body: { quizId, visibility: 'private', durationHours: 24 },
    });
    const edited = await edit('indian-geography', host.token);
    assert.equal(edited.quiz.subject, 'Geography');
    assert.equal(edited.durationHours, 24);
    await edit('indian-polity', host.token);
    const mine = '/profiles/rooms';
    await call('GET', mine, { status: 401 });
    assert.deepEqual((await call('GET', mine, { token: b.token })).rooms, []);
    assert.equal((await call('GET', mine + '?subjectId=polity', { token: a.token })).rooms[0].code, host.room.code);
    assert.deepEqual((await call('GET', mine + '?subjectId=geography', { token: a.token })).rooms, []);
    const pub = '/rooms/public?pace=self&subjectId=polity';
    assert.deepEqual((await call('GET', pub)).rooms, []);
    await call('PATCH', path, { token: host.token, body: { visibility: 'public' } });
    assert.equal((await call('GET', pub)).rooms[0].code, host.room.code);
    const privateRoom = await call('POST', '/rooms', { status: 201, body: { quizId: 'indian-polity',
      profileToken: b.token, visibility: 'private', durationHours: 24 } });
    const feed = '/rooms/public?pace=self&feed=home&limit=1';
    const readFeed = async (token, offset) => (await call('GET', `${feed}&offset=${offset}`, { token })).rooms
      .map(({ code, owned }) => ({ code, owned }));
    assert.deepEqual(await readFeed(b.token, 0), [{ code: privateRoom.room.code, owned: 1 }]);
    assert.deepEqual(await readFeed(b.token, 1), [{ code: host.room.code, owned: 0 }]);
    assert.deepEqual(await readFeed(b.token, 2), []);
    assert.deepEqual(await readFeed(undefined, 0), [{ code: host.room.code, owned: 0 }]);
    assert.deepEqual(await readFeed(a.token, 0), [{ code: host.room.code, owned: 1 }]);
    await call('POST', '/rooms/' + privateRoom.room.code + '/close', { token: privateRoom.token });
    assert.deepEqual(await readFeed(b.token, 0), [{ code: host.room.code, owned: 0 }]);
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
    await edit('indian-geography', guest.token, 403);
    await edit('indian-geography', host.token, 409);
    let room = results[0];
    for (let i=0; i<4; i++) {
      const questionId = room.question.id;
      const body = { questionId, optionId: ['3','1','4','2'][i] };
      await call('POST', path + '/advance', { token: guest.token, body: { questionId }, status: 409 });
      time += 1000;
      const answered = await call('POST', path + '/answers', { token: guest.token, body });
      assert.equal(answered.reveal, null);
      assert.equal(answered.canAdvance, true);
      assert.equal(answered.review, null);
      await call('POST', path + '/answers', { token: guest.token, body });
      room = await call('POST', path + '/advance', { token: guest.token, body: { questionId } });
    }
    assert.deepEqual(await readFeed(b.token, 0), []);
    assert.equal(room.result.score, 4);
    assert.equal(room.standings.finished.find(r => r.playerId === guest.room.you.id).totalTimeMs, 4000);
    assert.deepEqual(room.standings.notStarted.map(p => p.name), ['Ananya S']);
    assert.deepEqual((await call('GET', '/leaderboard')).entries.map(e => e.name), ['Meera']);
    const mixed = (await call('GET', '/leaderboard?quizId=indian-polity&includeDemo=true')).entries;
    assert.equal(mixed.filter(e => e.isDemo).length, 6);
    assert.deepEqual(mixed.map(e => e.rank), [1, 1, 3, 3, 5, 5, 7]);
    assert.equal(mixed.find(e => e.playerId === b.profile.id).score, 4);
    const weekly = await call('GET', '/leaderboard?period=weekly&includeDemo=true');
    assert.equal(weekly.scope.period, 'weekly');
    assert.deepEqual(weekly.entries.map(e => [e.name, e.score, e.quizzesCompleted]), [['Meera', 4, 1]]);
    const listed = (await call('GET', pub)).rooms[0];
    assert.equal(listed.finishedCount, 1);
    assert.equal(listed.topScore, 4);
    assert.deepEqual((await call('GET', pub, { token: b.token })).rooms, []);
    const history = await call('GET', '/profiles/history', { token: b.token });
    assert.equal(history.entries[0].code, host.room.code);
    assert.equal(history.entries[0].score, 4);
    assert.equal(history.entries[0].accuracy, 100);
    assert.equal(history.entries[0].answeredCount, 4);
    assert.equal(history.entries[0].placement, null);
    assert.equal(room.review.length, 4);
    const late = await join(c.token);
    assert.equal((await start(late.token)).question.number, 1);
    await call('POST',path+'/close',{token:late.token,status:403});
    await call('POST',path+'/close',{token:host.token});
    await call('POST',path+'/start',{token:host.token,status:409});
    assert.deepEqual((await call('GET',pub)).rooms,[]);
    time+=30000;
    const expired = await read(late.token);
    assert.equal(expired.reveal, null);
    assert.equal(expired.canAdvance, true);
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
      assert.equal(fast.feedback, undefined);
      if (i < 3) {
        assert.equal(fast.review, null);
        assert.equal(fast.deadlineAt, time + 30000);
      }
      if (i < 3) assert.equal(fast.question.number, i + 2);
    }
    assert.equal(fast.you.attempt, 'finished');
    assert.deepEqual(fast.result, { score: 3, maxScore: 4, answeredCount: 3 });
    const pairHistory = await call('GET', '/profiles/history', { token: c.token });
    assert.equal(pairHistory.entries[0].accuracy, 75);
    assert.equal(pairHistory.entries[0].answeredCount, 3);
    assert.deepEqual(pairHistory.entries[0].placement, { rank: 2, total: 2 });
    const firstProgress = await call('GET', '/profiles/progress', { token: b.token });
    assert.equal(firstProgress.days.length, 14);
    assert.equal(firstProgress.days[firstProgress.days.length - 1].quizzes, 1);
    assert.equal(firstProgress.subjects.find(subject => subject.id === 'polity').recent.accuracy, 100);
    assert.equal(firstProgress.accuracyChange, null);
    await call('GET', '/profiles/progress', { status: 401 });

    const waitingRoom = await call('POST', '/rooms', { status: 201, body: {
      quizId: 'indian-polity', profileToken: a.token, visibility: 'private', durationHours: 168,
    } });
    assert.equal(waitingRoom.room.closesAt - time, 86_400_000);
    const waitingPath = '/rooms/' + waitingRoom.room.code;
    const token = waitingRoom.token;
    let hostView = await call('POST', waitingPath + '/start', { token });
    while (hostView.question) {
      const { id, options } = hostView.question;
      hostView = await call('POST', waitingPath + '/answers', { token,
        body: { questionId: id, optionId: options[0].id, autoAdvance: true } });
    }
    const board = async () => (await call('GET', waitingPath, { token })).standings;
    assert.deepEqual((await board()).invited, []);
    await online();
    await call('POST', waitingPath + '/invites', { token, body: { profileId: b.profile.id } });
    assert.deepEqual((await board()).invited, [{ profileId: b.profile.id, name: 'Meera' }]);
    const arrival = await call('POST', waitingPath + '/join', { status: 201, body: { profileToken: b.token } });
    const joinedBoard = await board();
    assert.deepEqual(joinedBoard.invited, []);
    assert.deepEqual(joinedBoard.notStarted.map(p => p.name), ['Meera']);
    await call('POST', waitingPath + '/start', { token: arrival.token });
    assert.deepEqual((await board()).playing.map(p => p.name), ['Meera']);
    assert.ok((await call('GET', '/profiles/rooms', { token: a.token })).rooms.some(r => r.code === waitingRoom.room.code));
    time += 8 * 86_400_000;
    assert.deepEqual((await call('GET', '/profiles/rooms', { token: a.token })).rooms, []);
    assert.deepEqual((await call('GET', '/leaderboard?period=weekly')).entries, []);
    assert.equal((await call('GET', '/leaderboard?period=monthly&quizId=indian-polity')).entries[0].score, 4);
    time += 23 * 86_400_000;
    assert.deepEqual((await call('GET', '/leaderboard?period=monthly')).entries, []);
    assert.equal((await call('GET', '/leaderboard')).entries[0].score, 4);
    time = history.entries[0].finishedAt + 14 * 86_400_000;
    const followup = await call('POST', '/rooms', { status: 201, body: {
      quizId: 'indian-polity', mode: 'solo', profileToken: b.token, visibility: 'private', durationHours: 24,
    } });
    const followupPath = '/rooms/' + followup.room.code;
    let attempt = await call('POST', followupPath + '/start', { token: followup.token });
    while (attempt.question) {
      time = attempt.deadlineAt + 1;
      attempt = await call('POST', followupPath + '/advance', {
        token: followup.token, body: { questionId: attempt.question.id },
      });
    }
    const trend = await call('GET', '/profiles/progress', { token: b.token });
    assert.equal(trend.recent.accuracy, 0);
    assert.equal(trend.previous.accuracy, 100);
    assert.equal(trend.accuracyChange, -100);
    assert.equal(trend.subjects.find(subject => subject.id === 'polity').accuracyChange, -100);

  });
}
