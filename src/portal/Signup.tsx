import { useState, FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';

export default function Signup() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    const res = await fetch('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    const data = await res.json();
    setLoading(false);
    if (!res.ok) return setError(data.error || 'Signup failed');
    navigate(data.role === 'admin' ? '/admin' : data.role === 'team' ? '/team' : '/portal');
  }

  return (
    <div className="portal-shell">
      <div className="portal-narrow">
        <div className="portal-card">
          <div className="portal-eyebrow">ASHES CLIENT / TEAM / ADMIN PORTAL</div>
          <h1 className="portal-h1">Create portal account</h1>
          <p className="portal-sub">Portal accounts are for Ashes clients, staff and administrators. Normal product users should use the regular Ashes account.</p>
          {error && <div className="portal-error">{error}</div>}
          <form onSubmit={onSubmit}>
            <div className="portal-field"><label>Full name</label><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div className="portal-field"><label>Email</label><input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            <div className="portal-field"><label>Password (min 12 characters)</label><input type="password" required minLength={12} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></div>
            <button className="pill-btn solid" disabled={loading} style={{ width: '100%', justifyContent: 'center' }}>{loading ? 'Creating…' : 'Create portal account'}</button>
          </form>
          <p style={{ fontSize: '.68rem', marginTop: 20, color: '#8c8982' }}>Already have a portal account? <Link className="portal-link" to="/portal/login">Portal sign in</Link></p>
          <p style={{ fontSize: '.68rem', marginTop: 10, color: '#8c8982' }}>Using Ashes Brain or other Ashes products? <Link className="portal-link" to="/signup">Create normal Ashes account</Link></p>
          <p style={{ fontSize: '.68rem', marginTop: 8 }}><Link className="portal-link" to="/">← Back to Ashes</Link></p>
        </div>
      </div>
    </div>
  );
}
