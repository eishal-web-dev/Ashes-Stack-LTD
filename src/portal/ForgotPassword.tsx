import { useEffect, useRef, useState, type FormEvent } from 'react';
import GoogleSignInButton from './GoogleSignInButton';

async function post(action: string, body: Record<string, string>) {
  const response = await fetch('/api/auth/' + action, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body), cache: 'no-store',
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Please restart verification.');
  return data;
}

export default function ForgotPassword() {
  const [nonce, setNonce] = useState('');
  const [grant, setGrant] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    post('recovery-start', {}).then(data => setNonce(data.nonce))
      .catch(e => setError(e.message));
  }, []);

  async function verify(idToken: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const data = await post('recovery-verify', { idToken, mfaCode: code });
      setGrant(data.grant);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Verification failed.');
    } finally {
      setCode('');
      setBusy(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const password = String(fields.get('password'));
    if (password !== fields.get('confirm')) return setError('Passwords do not match.');
    if (password.trim().length < 12 || new TextEncoder().encode(password).length > 72)
      return setError('Use at least 12 characters and at most 72 UTF-8 bytes.');
    setBusy(true);
    setError('');
    try {
      await post('reset-password', { grant, password });
      setGrant('');
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please restart verification.');
    } finally { setBusy(false); }
  }

  return <div className="portal-shell"><div className="portal-narrow"><div className="portal-card">
    <div className="portal-eyebrow">ASHES / ADMIN ACCOUNT</div>
    <h1 className="portal-h1">{done ? 'Password updated' : grant ? 'Set a new password' : 'Forgot password?'}</h1>
    {error && <div role="alert" className="portal-error">{error} <a className="portal-link" href="/portal/login?forgot=1">Restart</a></div>}
    {done ? <p role="status" className="portal-sub">Your portal sessions are signed out. Sign in again with your new password and a fresh authenticator code if enabled.</p>
      : grant ? <form onSubmit={save}>
        <p className="portal-sub">You have five minutes. Use at least 12 characters. This signs you out on all portal devices.</p>
        {['password', 'confirm'].map(name => <div className="portal-field" key={name}>
          <label htmlFor={name}>{name === 'password' ? 'New password' : 'Confirm new password'}</label>
          <input id={name} name={name} type="password" required minLength={12} autoComplete="new-password" />
        </div>)}
        <button className="pill-btn solid" disabled={busy}>{busy ? 'Saving…' : 'Reset password'}</button>
      </form> : <>
        <p className="portal-sub">Verify your admin Google account to reset your portal password. If two-factor authentication is on, enter your code before continuing with Google.</p>
        <div className="portal-field">
          <label htmlFor="recovery-code">Authenticator or recovery code (if enabled)</label>
          <input id="recovery-code" autoComplete="one-time-code" value={code} onChange={e => setCode(e.target.value)} />
        </div>
        {nonce && <GoogleSignInButton onError={setError} recovery={{ nonce, verify }} />}
        {busy && <p role="status">Verifying…</p>}
        <p className="portal-sub">Client or team member? Contact your administrator for help.</p>
      </>}
    <p style={{marginTop:20}}><a className="portal-link" href="/portal/login">{done ? 'Sign in' : '← Back to sign in'}</a></p>
  </div></div></div>;
}
