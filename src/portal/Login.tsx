import ForgotPassword from './ForgotPassword';
import { useState, FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import GoogleSignInButton from './GoogleSignInButton';

export default function Login() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [form, setForm] = useState({ email: '', password: '', mfaCode: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (searchParams.has('forgot')) return <ForgotPassword />;

  function safeNext() {
    const next = searchParams.get('next') || '';
    if (next.startsWith('/oauth/authorize?')) return next;
    if (next.startsWith('/api/account-google?sso=issue&return=')) return next;
    return '';
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    const data = await res.json();
    setLoading(false);
    if (!res.ok) return setError(data.error || 'Login failed');
    const next = safeNext();
    if (next) {
      window.location.assign(next);
      return;
    }
    navigate(data.role === 'admin' ? '/admin' : data.role === 'team' ? '/team' : '/portal');
  }

  return (
    <div className="portal-shell">
      <div className="portal-narrow">
        <div className="portal-card">
          <div className="portal-eyebrow">ASHES CLIENT / TEAM / ADMIN PORTAL</div>
          <h1 className="portal-h1">Portal sign in</h1>
          <p className="portal-sub">Access client projects, documents, invoices, team tools or admin controls.</p>
          {error && <div className="portal-error">{error}</div>}
          <form onSubmit={onSubmit}>
            <div className="portal-field">
              <label>Email</label>
              <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div className="portal-field">
              <div style={{display:'flex', justifyContent:'space-between', alignItems:'baseline'}}>
                <label htmlFor="portal-password">Password</label>
                <a className="portal-link" style={{fontSize:'.8rem'}} href="/portal/login?forgot=1">Forgot password?</a>
              </div>
              <input id="portal-password" autoComplete="current-password" type="password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </div>
            <div className="portal-field">
              <label>Authenticator or recovery code (if enabled)</label>
              <input type="text" autoComplete="one-time-code" value={form.mfaCode} onChange={(e) => setForm({ ...form, mfaCode: e.target.value })} />
            </div>
            <button className="pill-btn solid" disabled={loading} style={{ width: '100%', justifyContent: 'center' }}>
              {loading ? 'Signing in…' : 'Sign in to portal'}
            </button>
          </form>
          {!safeNext() && <GoogleSignInButton onError={setError} mfaCode={form.mfaCode} />}
          <p style={{ fontSize: '.68rem', marginTop: 20, color: '#8c8982' }}>
            Need a portal account? <Link className="portal-link" to="/portal/signup">Create portal account</Link>
          </p>
          <p style={{ fontSize: '.68rem', marginTop: 10, color: '#8c8982' }}>
            Just using Ashes Brain or Ashes products? <Link className="portal-link" to="/login">Use normal Ashes sign in</Link>
          </p>
          <p style={{ fontSize: '.68rem', marginTop: 8 }}>
            <Link className="portal-link" to="/">← Back to Ashes</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
