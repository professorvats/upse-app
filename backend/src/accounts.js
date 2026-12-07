import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';

const google = new OAuth2Client();
const hash = value => createHash('sha256').update(value).digest('hex');
const secret = () => randomBytes(32).toString('base64url');
const fail = (statusCode, message) => { throw Object.assign(new Error(message), { statusCode }); };
export const profileLookup = `SELECT id, name FROM profiles WHERE token_hash=? OR id IN
  (SELECT profile_id FROM account_sessions WHERE token_hash=? AND expires_at>?)`;

export function accountRoutes(api, database, bearer, config, store) {
  const clientId = process.env.GOOGLE_CLIENT_ID || '880195173386-9si4foq2h4j6rg5f9qu7kubiesinqeoq.apps.googleusercontent.com';
  const plans = { monthly: process.env.RAZORPAY_MONTHLY_PLAN_ID, yearly: process.env.RAZORPAY_YEARLY_PLAN_ID };
  const billing = Boolean(clientId && process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET && plans.monthly && plans.yearly);
  api.get('/account/config', async () => ({ clientId: clientId || null, billing }));
  api.post('/account/google', {config}, async req => {
    if (!clientId) fail(503, 'Google sign-in is unavailable.');
    if (typeof req.body?.credential !== 'string') fail(400, 'Missing sign-in credential.');
    let identity;
    try {
      identity = (await google.verifyIdToken({ idToken: req.body.credential, audience: clientId })).getPayload();
    } catch { fail(401, 'Sign-in expired. Choose your Google account again.'); }
    if (!identity?.sub) fail(401, 'Invalid account.');
    return database.transaction('write', async db => {
      let profile = await db.get('SELECT id,name FROM profiles JOIN google_accounts ON profile_id=id WHERE subject=?', identity.sub);
      if (!profile) {
        const guest = bearer(req);
        profile = guest && await db.get('SELECT id,name FROM profiles WHERE token_hash=?' + db.rowLock, hash(guest));
        if (profile) await db.run('UPDATE profiles SET token_hash=? WHERE id=?', hash(secret()), profile.id);
        else {
          profile = {id: randomUUID(), name: 'Quiz player'};
          await db.run('INSERT INTO profiles (id,name,token_hash) VALUES (?,?,?)', profile.id, profile.name, hash(secret()));
        }
        await db.run('INSERT INTO google_accounts VALUES (?,?)', identity.sub, profile.id);
      }
      const token = secret();
      await db.run('DELETE FROM account_sessions WHERE expires_at<=?', Date.now());
      await db.run('INSERT INTO account_sessions VALUES (?,?,?)', hash(token), profile.id, Date.now()+30*86400000);
      return {profile, token, google: true};
    });
  });
  api.post('/account/logout', async req => {
    if (bearer(req)) await database.transaction('write', db => db.run('DELETE FROM account_sessions WHERE token_hash=?', hash(bearer(req))));
    return {ok:true};
  });
  async function provider(path, body) {
    const auth = Buffer.from(process.env.RAZORPAY_KEY_ID + ':' + process.env.RAZORPAY_KEY_SECRET).toString('base64');
    const response = await fetch('https://api.razorpay.com/v1/'+path, {
      method: body ? 'POST' : 'GET', headers: {Authorization: 'Basic '+auth, 'Content-Type':'application/json'},
      body: body && JSON.stringify(body), signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) fail(503, 'Billing is temporarily unavailable. Try again.');
    return response.json();
  }
  async function account(db, req) {
    const token = bearer(req);
    const row = token && await db.get(`SELECT id FROM profiles WHERE id IN
      (SELECT profile_id FROM account_sessions WHERE token_hash=? AND expires_at>?)` + db.rowLock, hash(token), Date.now());
    if (!row) fail(401, 'Sign in with Google to manage your plan.');
    return row.id;
  }
  api.post('/account/checkout', {config}, async req => {
    if (!billing) fail(503, 'Paid plans are unavailable.');
    const period = req.body?.plan;
    if (!Object.hasOwn(plans, period)) fail(400, 'Choose a monthly or yearly plan.');
    return database.transaction('write', async db => {
      const id = await account(db, req);
      const saved = await db.get('SELECT * FROM subscriptions WHERE profile_id=?', id);
      if (saved) {
        const existing = await provider('subscriptions/'+saved.provider_id);
        if (existing.status === 'created' && saved.plan === period) return {url:existing.short_url};
        if (!['expired','cancelled','completed'].includes(existing.status)) fail(409, 'Manage your existing checkout before starting another plan.');
      }
      const plan = await provider('plans/'+plans[period]);
      if (plan.period !== period || plan.interval !== 1 || plan.item.currency !== 'INR' || plan.item.amount !== (period==='monthly'?59900:239900))
        fail(503, 'The billing plan needs to be updated.');
      const sub = await provider('subscriptions', {plan_id:plans[period], total_count:period==='monthly'?60:5, quantity:1, customer_notify:1, expire_by:Math.floor(Date.now()/1000)+3600});
      await db.run(`INSERT INTO subscriptions VALUES (?,?,?) ON CONFLICT(profile_id) DO UPDATE SET
        provider_id=excluded.provider_id, plan=excluded.plan`, id, sub.id, period);
      return {url:sub.short_url};
    });
  });
  api.get('/account/membership', async req => {
    const saved = await database.transaction('read', async db => db.get('SELECT * FROM subscriptions WHERE profile_id=?', await account(db, req)));
    if (!saved) return {status:'free'};
    const sub = await provider('subscriptions/'+saved.provider_id);
    const enabled = Number(sub.paid_count)>0 && Number(sub.current_end)*1000>Date.now() && ['active','completed','cancelled'].includes(sub.status);
    const scores = new Map();
    if (enabled) for (const {quiz,score} of await store.history(bearer(req))) {
      const item = scores.get(quiz.subject) || {subject:quiz.subject,correct:0,total:0};
      item.correct += score; item.total += quiz.questionCount; scores.set(quiz.subject,item);
    }
    return {status:sub.status, plan:saved.plan, url:sub.short_url, scores:[...scores.values()]};
  });
}
