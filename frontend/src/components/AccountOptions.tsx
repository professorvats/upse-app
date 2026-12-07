import { useEffect, useRef, useState } from 'react';
import { request, type ProfileSession } from '../api';

interface GoogleId {
  initialize(options: {client_id: string; callback: (response: {credential: string}) => void}): void;
  renderButton(element: HTMLElement, options: {type: string; theme: string; size: string}): void;
}
declare global { interface Window { google?: {accounts: {id: GoogleId}} } }
let library: Promise<GoogleId> | undefined;
function googleLibrary() {
  if (!library) library = new Promise<GoogleId>((resolve,reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.onload = () => window.google ? resolve(window.google.accounts.id) : reject(new Error('Google sign-in could not load.'));
    script.onerror = () => reject(new Error('Google sign-in could not load. You can still play as a guest.'));
    document.head.append(script);
  }).catch(error => { library = undefined; throw error; });
  return library;
}
interface Membership { status: string; plan?: string; url?: string; scores?: {subject:string; correct:number; total:number}[] }
export function AccountOptions({current, onDone}: {current: ProfileSession | null; onDone:(value:ProfileSession)=>void}) {
  const mount = useRef<HTMLDivElement>(null);
  const complete = useRef(onDone);
  complete.current = onDone;
  const [billing,setBilling] = useState(false);
  const [membership,setMembership] = useState<Membership>();
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    async function configure() {
      const settings = await request<{clientId:string|null;billing:boolean}>('/account/config');
      if (!live) return;
      setBilling(settings.billing);
      if (current?.google) {
        const value = await request<Membership>('/account/membership',{token:current.token});
        if (live) setMembership(value);
      } else if (settings.clientId) {
        const google = await googleLibrary();
        if (!live || !mount.current) return;
        google.initialize({client_id:settings.clientId, callback: async ({credential}) => {
          try {
            const value = await request<ProfileSession>('/account/google',{method:'POST',token:current?.token, body:{credential}});
            if (live) complete.current(value);
          } catch (err) { if (live) setError((err as Error).message); }
        }});
        google.renderButton(mount.current,{type:'standard',theme:'outline',size:'large'});
      }
    }
    configure().catch(err => { if (live) setError(err.message); });
    return () => { live=false; };
  },[current]);
  async function checkout(plan:string) {
    setBusy(true); setError('');
    try {
      const {url} = await request<{url:string}>('/account/checkout',{method:'POST',token:current?.token,body:{plan}});
      window.location.assign(url);
    } catch (err) { setBusy(false); setError((err as Error).message); }
  }
  return <div className="account-options">
    {!current?.google && <><p className="small">Sign in with Google to keep your scores across devices.</p><div ref={mount}/></>}
    <details><summary>QuizBattel Plus · Plans</summary>
      <p>See your accuracy by subject across your last 100 finished quizzes.</p>
      <p><strong>₹599 / month</strong> or <strong>₹2,399 / year</strong>. Plans renew automatically for up to five years. Basic practice and quiz history are free.</p>
      {membership?.url && <a href={membership.url}>Manage {membership.plan} subscription · {membership.status}</a>}
      {membership?.scores?.map(item => <p key={item.subject}>{item.subject} · {item.correct} of {item.total} correct</p>)}
      {billing && current?.google && membership && ['free','expired','completed','cancelled'].includes(membership.status) ?
        <div className="inline">{['monthly','yearly'].map(plan=><button key={plan} type="button" className="btn btn--secondary" disabled={busy} onClick={()=>void checkout(plan)}>Choose {plan}</button>)}</div>
        : !billing ? <p className="small">Paid enrollment is currently closed.</p> : !current?.google && <p className="small">Sign in to choose a plan.</p>}
    </details>
    {current?.google && <button type="button" className="btn btn--secondary" onClick={async()=>{
      try {
        await request('/account/logout',{method:'POST',token:current.token});
        localStorage.removeItem('upsc-prep:profile');
        for (const key of Object.keys(sessionStorage)) if (key.startsWith('upsc-prep:')) sessionStorage.removeItem(key);
        window.location.assign('/');
      } catch (err) { setError((err as Error).message); }
    }}>Sign out</button>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
