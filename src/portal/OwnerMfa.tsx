import { useEffect, useState } from 'react';

export default function OwnerMfa() {
  const [status, setStatus] = useState<{enabled: boolean; configured: boolean} | null>(null);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [pending, setPending] = useState<{secret:string; ticket:string} | null>(null);
  const [recovery, setRecovery] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { fetch('/api/admin/owner-mfa', {cache:'no-store'}).then(async r=>{if (!r.ok) throw new Error('Could not check authenticator status'); setStatus(await r.json());}).catch(e=>setError(e.message)); }, []);
  async function enroll(action: 'begin' | 'confirm') {
    setError(''); setBusy(true);
    try {
      const r = await fetch('/api/admin/owner-mfa', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({action,password, ticket:pending?.ticket, code})});
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'Could not complete enrollment');
      if (action === 'begin') setPending({secret:data.secret,ticket:data.ticket});
      else { setRecovery(data.recoveryCodes); setPending(null); setPassword(''); setCode(''); setStatus({enabled:true,configured:true}); }
    } catch (e) { setError(e instanceof Error ? e.message : 'Enrollment failed'); }
    finally {setBusy(false);}
  }
  return <div className="portal-card">
    <h2 className="portal-h2">Administrator two-factor authentication</h2>
    {error && <div className="portal-error">{error}</div>}
    {status?.enabled ? <div className="portal-success">Authenticator enabled. A fresh code or unused recovery code is required at sign-in.</div> : status?.configured ? <>
      <p className="portal-sub">Set up an authenticator app. Your current portal password is required. Save the recovery codes before leaving this page.</p>
      <div className="portal-field"><label>Current portal password</label><input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} /></div>
      {!pending ? <button type="button" className="pill-btn" disabled={!password || busy} onClick={()=>enroll('begin')}>Set up authenticator</button> : <>
        <p className="portal-sub">In your authenticator app add a time-based account named Ashes Stack, using this private setup key. Never share it.</p>
        <div className="portal-field"><input type="text" readOnly value={pending.secret} /></div>
        <div className="portal-field"><label>6-digit authenticator code</label><input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={e=>setCode(e.target.value)} /></div>
        <button type="button" className="pill-btn" disabled={!password || !/^\d{6}$/.test(code) || busy} onClick={()=>enroll('confirm')}>Confirm and enable</button>
        <button type="button" className="pill-btn tiny" onClick={()=>{setPending(null);setCode('');}}>Cancel</button>
      </>}
    </> : status && <p className="portal-sub">Authenticator enrollment is not configured yet.</p>}
    {recovery.length > 0 && <div className="portal-success">
      <strong>Save these one-time recovery codes securely now.</strong>
      <ul>{recovery.map(c=><li key={c}><code>{c}</code></li>)}</ul>
      <p>They will not appear again. Your old sessions are revoked; wait for a fresh authenticator code before signing in.</p>
      <button className="pill-btn" type="button" onClick={()=>window.location.assign('/portal/login')}>I've saved my codes — sign in</button>
    </div>}
  </div>;
}
