import React, { useEffect, useState } from 'react';
import { Printer, Users, Shield } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../contexts/AuthContext';

export default function SettingsPage() {
  const { user } = useAuth();
  const [printers, setPrinters] = useState([]);
  const [users, setUsers] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [newUser, setNewUser] = useState({ username: '', email: '', fullName: '', password: '', role: 'user' });

  const loadAll = () => {
    api.get('/printers').then((r) => setPrinters(r.data.printers || [])).catch(() => {});
    if (user?.role === 'admin') {
      api.get('/auth/users').then((r) => setUsers(r.data.users || [])).catch(() => {});
      api.get('/reports/audit-logs').then((r) => setAuditLogs(r.data.logs || [])).catch(() => {});
    }
  };

  useEffect(() => { loadAll(); }, [user]);

  const updatePrinter = async (id, patch) => {
    await api.patch(`/printers/${id}`, patch);
    loadAll();
  };

  const createUser = async (e) => {
    e.preventDefault();
    try {
      await api.post('/auth/users', newUser);
      setNewUser({ username: '', email: '', fullName: '', password: '', role: 'user' });
      loadAll();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to create user');
    }
  };

  const updateUserAccount = async (id, patch) => {
    try {
      await api.patch(`/auth/users/${id}`, patch);
      loadAll();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to update user');
    }
  };

  const handleSetPassword = async (u) => {
    const newPassword = window.prompt(`Enter a new password for ${u.username} (min 6 characters):`);
    if (newPassword === null) return;
    if (newPassword.length < 6) {
      alert('New password must be at least 6 characters.');
      return;
    }
    await updateUserAccount(u._id, { password: newPassword });
  };

  const pendingUsers = users.filter((u) => u.approvalStatus === 'pending');
  const managedUsers = users.filter((u) => u.approvalStatus !== 'pending');
  const activeAdminCount = users.filter((u) => u.role === 'admin' && u.isActive).length;
  const adminLimitReached = activeAdminCount >= 3;
  const currentUserId = String(user?.id || user?._id || '');

  if (user?.role !== 'admin') {
    return null;
  }

  return (
    <div>
      <div className="editorial-header">
        <div>
          <div className="editorial-kicker">System &amp; Hardware</div>
          <h1 className="editorial-title">Settings</h1>
          <p className="editorial-subtitle">
            Thermal printer profiles (TSC &amp; Zenpert TSPL-N 203 DPI), user roles, and audit logs.
          </p>
        </div>
      </div>

      {/* Printers */}
      <div className="card card-pad" style={{ marginBottom: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
          <Printer size={17} />
          <h3 style={{ fontSize: 16, fontWeight: 700 }}>Printer Configuration</h3>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Printer Name</th>
                <th>DPI</th>
                <th>Label (W×H mm)</th>
                <th>Darkness</th>
                <th>Speed</th>
                <th>Gap (mm)</th>
                <th>Default</th>
              </tr>
            </thead>
            <tbody>
              {printers.map((p) => (
                <tr key={p._id}>
                  <td style={{ fontWeight: 600 }}>{p.name}</td>
                  <td>{p.resolutionDpi} DPI</td>
                  <td className="mono">{p.widthMm} × {p.heightMm}</td>
                  <td>
                    {['admin', 'operator'].includes(user?.role) ? (
                      <select
                        className="select"
                        style={{ padding: '4px 8px', fontSize: 12 }}
                        value={p.darkness ?? 12}
                        onChange={(e) => updatePrinter(p._id, { darkness: Number(e.target.value) })}
                      >
                        <option value={10}>10</option>
                        <option value={12}>12 (Default)</option>
                        <option value={14}>14</option>
                        <option value={15}>15</option>
                      </select>
                    ) : (p.darkness ?? 12)}
                  </td>
                  <td>
                    {['admin', 'operator'].includes(user?.role) ? (
                      <select
                        className="select"
                        style={{ padding: '4px 8px', fontSize: 12 }}
                        value={p.speed ?? 2}
                        onChange={(e) => updatePrinter(p._id, { speed: Number(e.target.value) })}
                      >
                        {[1, 2, 3, 4, 5, 6].map((s) => (
                          <option key={s} value={s}>{s} IPS{s === 2 ? ' (Default)' : ''}</option>
                        ))}
                      </select>
                    ) : `${p.speed ?? 2} IPS`}
                  </td>
                  <td>{p.gapMm}</td>
                  <td>
                    {p.isDefault ? (
                      <span className="badge badge-success">Default</span>
                    ) : user?.role === 'admin' ? (
                      <button className="btn btn-sm btn-outline" onClick={() => updatePrinter(p._id, { isDefault: true })}>Set Default</button>
                    ) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* User Management (Admin) */}
      {user?.role === 'admin' && (
        <>
          {/* Waiting for Approval */}
          <div className="card card-pad" style={{ marginBottom: 24 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Users size={17} />
                <h3 style={{ fontSize: 16, fontWeight: 700 }}>Waiting for Approval</h3>
              </div>
              <span className="badge badge-warning">{pendingUsers.length} Pending</span>
            </div>

            {pendingUsers.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No accounts waiting for approval.</div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Username</th>
                      <th>Full Name</th>
                      <th>Email</th>
                      <th>Requested Role</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pendingUsers.map((u) => (
                      <tr key={u._id}>
                        <td className="mono" style={{ fontWeight: 600 }}>{u.username}</td>
                        <td>{u.fullName}</td>
                        <td>{u.email}</td>
                        <td><span className="badge badge-blue">{u.requestedRole || 'operator'}</span></td>
                        <td>
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              onClick={() => updateUserAccount(u._id, { role: 'user', approvalStatus: 'approved' })}
                            >
                              Approve as User
                            </button>
                            {u.requestedRole === 'admin' && !adminLimitReached && (
                              <button
                                type="button"
                                className="btn btn-sm btn-blue"
                                onClick={() => {
                                  if (window.confirm(`Approve ${u.username} as Admin?`)) {
                                    updateUserAccount(u._id, { role: 'admin', approvalStatus: 'approved' });
                                  }
                                }}
                              >
                                Approve as Admin
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-sm btn-outline"
                              style={{ color: 'var(--status-danger)' }}
                              onClick={() => {
                                if (window.confirm(`Reject ${u.username}?`)) {
                                  updateUserAccount(u._id, { approvalStatus: 'rejected' });
                                }
                              }}
                            >
                              Reject
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card card-pad" style={{ marginBottom: 24 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
              <Users size={17} />
              <h3 style={{ fontSize: 16, fontWeight: 700 }}>User Management</h3>
            </div>

            <form onSubmit={createUser} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginBottom: 18 }}>
              <input className="input" placeholder="Username" value={newUser.username} onChange={(e) => setNewUser({ ...newUser, username: e.target.value })} required />
              <input className="input" placeholder="Full Name" value={newUser.fullName} onChange={(e) => setNewUser({ ...newUser, fullName: e.target.value })} required />
              <input className="input" type="email" placeholder="Email" value={newUser.email} onChange={(e) => setNewUser({ ...newUser, email: e.target.value })} required />
              <input className="input" type="password" placeholder="Password" value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} required />
              <select className="select" value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}>
                <option value="user">User</option>
                {!adminLimitReached && <option value="admin">Admin</option>}
                <option value="operator">Operator</option>
                <option value="readonly">Read-Only</option>
              </select>
              <button type="submit" className="btn btn-primary">Add User</button>
            </form>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Username</th>
                    <th>Full Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {managedUsers.map((u) => {
                    const isSelf = String(u._id) === currentUserId;
                    return (
                      <tr key={u._id}>
                        <td className="mono" style={{ fontWeight: 600 }}>{u.username}</td>
                        <td>{u.fullName}</td>
                        <td>{u.email}</td>
                        <td><span className="badge badge-blue">{u.role}</span></td>
                        <td><span className={`badge ${u.isActive ? 'badge-success' : 'badge-danger'}`}>{u.isActive ? 'Active' : 'Disabled'}</span></td>
                        <td>
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="btn btn-sm btn-outline"
                              onClick={() => handleSetPassword(u)}
                            >
                              Set Password
                            </button>
                            {u.isActive ? (
                              !isSelf && (
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline"
                                  style={{ color: 'var(--status-danger)' }}
                                  onClick={() => updateUserAccount(u._id, { isActive: false })}
                                >
                                  Disable
                                </button>
                              )
                            ) : (
                              <button
                                type="button"
                                className="btn btn-sm btn-primary"
                                onClick={() => updateUserAccount(u._id, { isActive: true, approvalStatus: 'approved' })}
                              >
                                Enable
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card card-pad">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
              <Shield size={17} />
              <h3 style={{ fontSize: 16, fontWeight: 700 }}>Recent Audit Logs</h3>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>User</th>
                    <th>Action</th>
                    <th>Entity</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.slice(0, 25).map((l) => (
                    <tr key={l._id}>
                      <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>{new Date(l.createdAt).toLocaleString()}</td>
                      <td className="mono">{l.username} ({l.role})</td>
                      <td><span className="badge badge-neutral">{l.action}</span></td>
                      <td className="mono" style={{ fontSize: 12 }}>{l.entityType} {l.entityId}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
