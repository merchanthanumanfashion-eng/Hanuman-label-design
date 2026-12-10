import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, ArrowRight } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('admin123');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(username, password);
      navigate('/');
    } catch (err) {
      setError(err.response?.data?.error || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      minHeight: '100vh',
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
      background: 'var(--bg-ivory)'
    }}>
      <div style={{
        background: 'var(--bg-graphite)',
        color: 'var(--text-on-dark)',
        padding: '56px 48px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between'
      }}>
        <div>
          <div style={{ fontSize: 11, letterSpacing: '0.24em', color: '#8B9098', fontWeight: 600 }}>
            HANUMAN FASHION
          </div>
          <h1 style={{ fontFamily: 'var(--font-editorial)', fontSize: 54, lineHeight: 1.02, marginTop: 10 }}>
            THREADSTOCK
          </h1>
          <p style={{ color: '#B6BAC2', maxWidth: 420, marginTop: 18, fontSize: 15 }}>
            Centralized Garment Product Intelligence, Visual Cataloguing &amp; Smart Thermal Label Printing System.
          </p>
        </div>

        <div style={{ borderTop: '1px solid var(--border-dark)', paddingTop: 24, display: 'flex', gap: 28, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: 24, fontWeight: 700 }}>9</div>
            <div style={{ fontSize: 11, color: '#8B9098', textTransform: 'uppercase', letterSpacing: '0.1em' }}>Apparel Brands</div>
          </div>
          <div>
            <div style={{ fontSize: 24, fontWeight: 700 }}>3,759</div>
            <div style={{ fontSize: 11, color: '#8B9098', textTransform: 'uppercase', letterSpacing: '0.1em' }}>LSDX Templates</div>
          </div>
          <div>
            <div style={{ fontSize: 24, fontWeight: 700 }}>203 DPI</div>
            <div style={{ fontSize: 11, color: '#8B9098', textTransform: 'uppercase', letterSpacing: '0.1em' }}>TSC &amp; Zenpert TSPL</div>
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 36 }}>
        <div className="card card-pad" style={{ width: '100%', maxWidth: 420, padding: 34 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--accent-blue)', fontSize: 12, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase' }}>
            <Lock size={14} /> Secure Workspace Access
          </div>
          <h2 style={{ fontFamily: 'var(--font-editorial)', fontSize: 30, marginTop: 8, marginBottom: 6 }}>Sign In</h2>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 22 }}>
            Authenticate to access product intelligence and label printing.
          </p>

          {error && (
            <div style={{ padding: '10px 12px', background: 'rgba(190, 18, 60, 0.08)', color: 'var(--status-danger)', borderRadius: 6, fontSize: 13, marginBottom: 16 }}>
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>Username or Email</label>
              <input
                className="input"
                style={{ width: '100%' }}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>Password</label>
              <input
                type="password"
                className="input"
                style={{ width: '100%' }}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <button type="submit" className="btn btn-primary" style={{ marginTop: 6, padding: '11px 16px' }} disabled={loading}>
              {loading ? 'Signing in...' : <>Enter Threadstock <ArrowRight size={15} /></>}
            </button>
          </form>

          <div style={{ marginTop: 22, paddingTop: 16, borderTop: '1px solid var(--border-subtle)', fontSize: 12, color: 'var(--text-muted)' }}>
            <div style={{ fontWeight: 600, marginBottom: 6 }}>Quick Role Credentials:</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => { setUsername('admin'); setPassword('admin123'); }}>Admin</button>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => { setUsername('operator'); setPassword('operator123'); }}>Operator</button>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => { setUsername('viewer'); setPassword('viewer123'); }}>Read-Only</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
