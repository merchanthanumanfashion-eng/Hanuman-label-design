import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, Unlock, ArrowRight, UserPlus } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import api from '../services/api';

export default function LoginPage() {
  const { login, register, logout } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [accountType, setAccountType] = useState('user'); // 'user' | 'admin'
  const [adminLimitReached, setAdminLimitReached] = useState(false);
  const [adminSecretCode, setAdminSecretCode] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  const refreshRegistrationStatus = () => {
    api.get('/auth/registration-status')
      .then((res) => {
        const limitReached = Boolean(res.data?.adminLimitReached);
        setAdminLimitReached(limitReached);
        if (limitReached) {
          setAccountType((prev) => (mode === 'register' && prev === 'admin' ? 'user' : prev));
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    refreshRegistrationStatus();
  }, []);

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError('');
    setSuccess('');
    setPassword('');
    setConfirmPassword('');
    setAdminSecretCode('');
    setShowPassword(false);
    setShowConfirmPassword(false);
    if (nextMode === 'register') {
      setAccountType('user');
      refreshRegistrationStatus();
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);
    try {
      if (mode === 'login') {
        const loggedInUser = await login(username, password);
        if (accountType === 'admin' && loggedInUser?.role !== 'admin') {
          logout();
          setError('This account is a User account. Please select User to sign in.');
          setLoading(false);
          return;
        }
        const goAdmin = loggedInUser?.role === 'admin' && accountType === 'admin';
        localStorage.setItem('threadstock_view_mode', goAdmin ? 'admin' : 'user');
        navigate(goAdmin ? '/' : '/brands');
      } else if (mode === 'register') {
        if (password !== confirmPassword) {
          setError('Passwords do not match');
          setLoading(false);
          return;
        }
        const wantsAdmin = accountType === 'admin' && !adminLimitReached;
        const result = await register({
          fullName,
          username,
          email,
          password,
          role: wantsAdmin ? 'admin' : 'user',
          ...(wantsAdmin ? { adminSecretCode } : {})
        });
        setSuccess(result?.message || 'Account created successfully. You can now sign in.');
        setMode('login');
        setAccountType(result?.user?.role === 'admin' ? 'admin' : 'user');
        setPassword('');
        setConfirmPassword('');
        setAdminSecretCode('');
        refreshRegistrationStatus();
      }
    } catch (err) {
      const msg =
        err.response?.data?.error ||
        (err.response?.status === 404
          ? 'Register endpoint not found (404) — restart the backend server'
          : err.message) ||
        'Request failed';
      if (/admin registration is closed/i.test(msg)) {
        setAdminLimitReached(true);
        setAccountType('user');
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const titles = {
    login: { heading: 'Sign In', sub: 'Authenticate to access product intelligence and label printing.' },
    register: { heading: 'Register', sub: 'Create a new workspace account.' }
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
          <h2 style={{ fontFamily: 'var(--font-editorial)', fontSize: 30, marginTop: 8, marginBottom: 6 }}>
            {titles[mode].heading}
          </h2>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 22 }}>
            {titles[mode].sub}
          </p>

          {error && (
            <div style={{ padding: '10px 12px', background: 'rgba(190, 18, 60, 0.08)', color: 'var(--status-danger)', borderRadius: 6, fontSize: 13, marginBottom: 16 }}>
              {error}
            </div>
          )}

          {success && (
            <div style={{ padding: '10px 12px', background: 'rgba(15, 118, 110, 0.1)', color: 'var(--status-success)', borderRadius: 6, fontSize: 13, marginBottom: 16 }}>
              {success}
            </div>
          )}

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Account Type</label>
              {mode === 'register' && adminLimitReached ? (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => setAccountType('user')}
                  >
                    User
                  </button>
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${accountType === 'user' ? 'btn-primary' : 'btn-outline'}`}
                    onClick={() => setAccountType('user')}
                  >
                    User
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${accountType === 'admin' ? 'btn-primary' : 'btn-outline'}`}
                    onClick={() => setAccountType('admin')}
                  >
                    Admin
                  </button>
                </div>
              )}
            </div>

            {mode === 'register' && accountType === 'admin' && !adminLimitReached && (
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>Admin Secret Code</label>
                <input
                  type="password"
                  className="input"
                  style={{ width: '100%' }}
                  placeholder="Enter admin secret code"
                  value={adminSecretCode}
                  onChange={(e) => setAdminSecretCode(e.target.value)}
                  required
                />
              </div>
            )}

            {mode === 'register' && (
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>Full Name</label>
                <input
                  className="input"
                  style={{ width: '100%' }}
                  placeholder="Enter full name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>
                {mode === 'login' ? 'Username or Email' : 'Username'}
              </label>
              <input
                className="input"
                style={{ width: '100%' }}
                placeholder={mode === 'login' ? 'Enter username or email' : 'Enter username'}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            </div>

            {mode !== 'login' && (
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>Email</label>
                <input
                  type="email"
                  className="input"
                  style={{ width: '100%' }}
                  placeholder="Enter email address"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>
                {mode === 'reset' ? 'New Password' : 'Password'}
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  type={showPassword ? 'text' : 'password'}
                  className="input"
                  style={{ width: '100%', paddingRight: 78 }}
                  placeholder={mode === 'reset' ? 'Enter new password' : 'Enter password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  style={{
                    position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)',
                    background: showPassword ? 'var(--accent-blue)' : 'var(--bg-ivory)',
                    color: showPassword ? '#fff' : 'var(--text-secondary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 5, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4,
                    padding: '4px 8px', fontSize: 11, fontWeight: 600
                  }}
                >
                  {showPassword ? <><Unlock size={12} /> Hide</> : <><Lock size={12} /> Show</>}
                </button>
              </div>
            </div>

            {mode !== 'login' && (
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>Confirm Password</label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    className="input"
                    style={{ width: '100%', paddingRight: 78 }}
                    placeholder="Confirm password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((v) => !v)}
                    aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    style={{
                      position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)',
                      background: showConfirmPassword ? 'var(--accent-blue)' : 'var(--bg-ivory)',
                      color: showConfirmPassword ? '#fff' : 'var(--text-secondary)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: 5, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4,
                      padding: '4px 8px', fontSize: 11, fontWeight: 600
                    }}
                  >
                    {showConfirmPassword ? <><Unlock size={12} /> Hide</> : <><Lock size={12} /> Show</>}
                  </button>
                </div>
              </div>
            )}

            <button type="submit" className="btn btn-primary" style={{ marginTop: 6, padding: '11px 16px' }} disabled={loading}>
              {loading ? 'Please wait...' : (
                <>
                  {mode === 'login' && <>Enter Threadstock <ArrowRight size={15} /></>}
                  {mode === 'register' && <>Create Account <ArrowRight size={15} /></>}
                </>
              )}
            </button>
          </form>

          {mode === 'login' && (
            <div style={{ marginTop: 14, fontSize: 12.5, color: 'var(--text-muted)' }}>
              Forgot your password? Ask your admin to set a new one.
            </div>
          )}

          <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid var(--border-subtle)', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {mode !== 'login' && (
              <button type="button" className="btn btn-outline btn-sm" onClick={() => switchMode('login')}>
                Back to Sign In
              </button>
            )}
            {mode !== 'register' && (
              <button type="button" className="btn btn-outline btn-sm" onClick={() => switchMode('register')}>
                <UserPlus size={13} /> Register
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
