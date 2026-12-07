import assert from 'node:assert/strict';
import test from 'node:test';
import { OAuth2Client } from 'google-auth-library';
import { buildApp } from '../src/app.js';

test('Google links guest history, creates independent device sessions and revokes only the signed-out device', async t => {
  const app = buildApp();
  t.after(() => app.close());
  t.mock.method(OAuth2Client.prototype, 'verifyIdToken', async ({idToken, audience}) => {
    assert.match(audience, /\.apps\.googleusercontent\.com$/);
    if (idToken !== 'test-credential') throw new Error('invalid');
    return {getPayload: () => ({sub:'test-subject'})};
  });
  const call = (url, method, payload, token) => app.inject({url:'/api/v1'+url, method, payload,
    headers:token ? {authorization:'Bearer '+token} : {}});
  const guest = (await call('/profiles','POST',{name:'Guest'})).json();
  const invalid = await call('/account/google','POST',{credential:'expired'},guest.token);
  assert.equal(invalid.statusCode,401);
  const signIn = async token => {
    const result = await call('/account/google','POST',{credential:'test-credential'},token);
    assert.equal(result.statusCode,200,result.body);
    return result.json();
  };
  const created = await call('/rooms', 'POST', { quizId: 'indian-polity', mode: 'solo',
    durationHours: 24, profileToken: guest.token, visibility: 'private' });
  assert.equal(created.statusCode, 201, created.body);
  const path = '/rooms/' + created.json().room.code;
  const first = await signIn(guest.token);
  const second = await signIn();
  assert.equal(first.profile.id,guest.profile.id);
  assert.equal(second.profile.id,guest.profile.id);
  assert.notEqual(first.token,second.token);
  const one = await call(path + '/join', 'POST', { profileToken: first.token, start: true });
  const two = await call(path + '/join', 'POST', { profileToken: second.token, start: true });
  assert.equal(one.statusCode, 201, one.body);
  assert.equal(two.statusCode, 201, two.body);
  assert.equal(one.json().room.you.attempt, 'playing');
  assert.equal(one.json().room.you.id, two.json().room.you.id);
  assert.equal(one.json().room.deadlineAt, two.json().room.deadlineAt);
  for (const token of [created.json().token, one.json().token, two.json().token]) {
    const state = await call(path, 'GET', undefined, token);
    assert.equal(state.statusCode, 200, state.body);
    assert.equal(state.json().question.id, one.json().room.question.id);
  }

  assert.equal((await call('/profiles/history','GET',undefined,guest.token)).statusCode,401);
  assert.equal((await call('/profiles/history','GET',undefined,first.token)).statusCode,200);
  assert.equal((await call('/account/membership','GET',undefined,second.token)).json().status,'free');
  assert.equal((await call('/account/logout','POST',undefined,first.token)).statusCode,200);
  assert.equal((await call('/profiles/history','GET',undefined,first.token)).statusCode,401);
  assert.equal((await call('/profiles/history','GET',undefined,second.token)).statusCode,200);
});

test('checkout validates INR pricing, reuses open checkout and checks paid access with the provider', async t => {
  const env = {RAZORPAY_KEY_ID:'test-id', RAZORPAY_KEY_SECRET:'test-secret', RAZORPAY_MONTHLY_PLAN_ID:'plan_m',RAZORPAY_YEARLY_PLAN_ID:'plan_y'};
  for (const [key,value] of Object.entries(env)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key]=previous; });
  }
  t.mock.method(OAuth2Client.prototype,'verifyIdToken',async()=>({getPayload:()=>({sub:'billing-test'})}));
  let price = 1;
  let creates = 0;
  let status = 'created';
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    const path = new URL(url).pathname;
    if (path.endsWith('/plans/plan_m')) return Response.json({period:'monthly',interval:1,item:{currency:'INR',amount:price}});
    if (path.endsWith('/subscriptions')) {
      assert.equal(JSON.parse(options.body).plan_id,'plan_m');
      creates++;
    }
    return Response.json({id:'sub_test',short_url:'https://example.invalid/checkout',status,
      paid_count:status==='active'?1:0,current_end:Math.ceil(Date.now()/1000)+3600});
  });
  const app = buildApp();
  t.after(()=>app.close());
  const call=(path,method,payload,token)=>app.inject({url:'/api/v1/account/'+path,method,payload,headers:token?{authorization:'Bearer '+token}:{}});
  const {token}=(await call('google','POST',{credential:'valid'})).json();
  assert.equal((await call('checkout','POST',{plan:'monthly'})).statusCode,401);
  assert.equal((await call('checkout','POST',{plan:'monthly'},token)).statusCode,503);
  assert.equal(creates,0);
  price=59900;
  for (let i=0;i<2;i++) assert.equal((await call('checkout','POST',{plan:'monthly'},token)).statusCode,200);
  assert.equal(creates,1);
  assert.equal((await call('membership','GET',undefined,token)).json().status,'created');
  status='active';
  assert.equal((await call('membership','GET',undefined,token)).json().status,'active');
  assert.equal((await call('checkout','POST',{plan:'yearly'},token)).statusCode,409);
});
