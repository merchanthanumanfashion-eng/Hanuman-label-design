import React, { useState, useEffect, useRef } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Globe, Layers, Grid, Shirt, Barcode,
  Image as ImageIcon, Tag, Printer, UploadCloud, BarChart3,
  Settings, Search, Menu, LogOut, Camera, X, User, History
} from 'lucide-react';
import api, { optimizeCloudinaryUrl } from '../services/api';
import { useAuth } from '../contexts/AuthContext';

const PRIMARY_NAV_ITEMS = [
  { to: '/brands', label: 'Brand Universe', icon: Globe },
  { to: '/categories', label: 'Product Categories', icon: Layers },
  { to: '/styles', label: 'Style Explorer', icon: Shirt },
  { to: '/skus', label: 'SKU Explorer', icon: Barcode },
  { to: '/label-studio', label: 'Label Studio', icon: Tag },
  { to: '/bulk-print', label: 'Bulk Label Printing', icon: Printer },
  { to: '/print-history', label: 'Print History', icon: History }
];

const ADMIN_NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/images', label: 'Product Image', icon: ImageIcon },
  { to: '/import-centre', label: 'Import Centre', icon: UploadCloud },
  { to: '/reports', label: 'Reports & Analytics', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: Settings }
];

export default function MainLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const viewMode = localStorage.getItem('threadstock_view_mode');
  const isAdmin = user?.role === 'admin' && viewMode !== 'user';
  const [collapsed, setCollapsed] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [showDropdown, setShowDropdown] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const searchRef = useRef(null);
  const profileRef = useRef(null);

  useEffect(() => {
    const handler = (e) => {
      if (searchRef.current && !searchRef.current.contains(e.target)) {
        setShowDropdown(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => {
    if (!query.trim()) {
      setResults(null);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await api.get('/catalog/search', { params: { q: query.trim() } });
        setResults(res.data);
        setShowDropdown(true);
      } catch {
        // ignore
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [query]);

  return (
    <div className="app-shell">
      <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
        <div className="sidebar-brand">
          {!collapsed && (
            <div className="brand-mark">
              <span className="title">HANUMAN FASHION</span>
              <span className="subtitle">THREADSTOCK</span>
            </div>
          )}
          <button
            className="btn btn-sm"
            style={{ background: 'transparent', color: '#B6BAC2', padding: 6 }}
            onClick={() => setCollapsed(!collapsed)}
            title="Toggle sidebar"
          >
            <Menu size={18} />
          </button>
        </div>

        <nav className="sidebar-nav">
          {PRIMARY_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                title={item.label}
              >
                <Icon size={17} style={{ flexShrink: 0 }} />
                {!collapsed && <span>{item.label}</span>}
              </NavLink>
            );
          })}

          {isAdmin && (
            <>
              <div
                style={{
                  marginTop: 14,
                  marginBottom: 8,
                  paddingTop: 14,
                  borderTop: '1px solid rgba(255, 255, 255, 0.08)'
                }}
              >
                {!collapsed && (
                  <div
                    style={{
                      padding: '0 12px',
                      fontSize: 10.5,
                      fontWeight: 700,
                      letterSpacing: '0.12em',
                      color: '#8B9098',
                      textTransform: 'uppercase',
                      userSelect: 'none'
                    }}
                  >
                    ADMIN
                  </div>
                )}
              </div>

              {ADMIN_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                    title={item.label}
                  >
                    <Icon size={17} style={{ flexShrink: 0 }} />
                    {!collapsed && <span>{item.label}</span>}
                  </NavLink>
                );
              })}
            </>
          )}
        </nav>

        <div className="sidebar-footer">
          {!collapsed && user && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div>
                <div style={{ color: '#F8F6F1', fontWeight: 600, fontSize: 12.5 }}>{user.fullName}</div>
                <div style={{ textTransform: 'uppercase', fontSize: 10, letterSpacing: '0.1em' }}>{user.role}</div>
              </div>
              <button
                onClick={logout}
                className="btn btn-sm"
                style={{ background: '#262930', color: '#E5E7EB', padding: 6 }}
                title="Sign out"
              >
                <LogOut size={14} />
              </button>
            </div>
          )}
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="global-search-wrap" ref={searchRef}>
            <Search size={16} style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', color: '#8B9098' }} />
            <input
              className="global-search-input"
              placeholder="Search Style ID, SKU, Seller SKU, VAN, Brand, Colour, Size..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => results && setShowDropdown(true)}
            />
            <button
              onClick={() => setScannerOpen(true)}
              title="Camera Barcode Scanner"
              style={{
                position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)',
                background: 'none', border: 'none', cursor: 'pointer', color: '#555961', display: 'flex'
              }}
            >
              <Camera size={16} />
            </button>

            {showDropdown && results && (
              <div className="search-dropdown">
                {results.styles?.length === 0 && results.skus?.length === 0 && results.brands?.length === 0 && (
                  <div style={{ padding: 14, fontSize: 13, color: '#8B9098' }}>No matching products or SKUs found.</div>
                )}

                {results.styles?.length > 0 && (
                  <div style={{ marginBottom: 8 }}>
                    <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.12em', color: '#8B9098', padding: '4px 8px' }}>STYLES</div>
                    {results.styles.map((st) => (
                      <div
                        key={st._id}
                        onClick={() => {
                          setShowDropdown(false);
                          navigate(`/product/${st._id}`);
                        }}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 10, padding: '7px 8px',
                          borderRadius: 6, cursor: 'pointer'
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.background = '#F3F1EC'}
                        onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                      >
                        {(st.cloudinaryUrl || st.primaryImage) ? (
                          <img src={optimizeCloudinaryUrl(st.cloudinaryUrl || st.primaryImage, 120)} alt={st.styleCode} loading="lazy" style={{ width: 36, height: 42, objectFit: 'cover', borderRadius: 4 }} />
                        ) : (
                          <div style={{ width: 36, height: 42, background: '#EFECE5', borderRadius: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, color: '#8B9098' }}>NO IMG</div>
                        )}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 600 }}>{st.styleCode} <span style={{ fontWeight: 400, color: '#555961' }}>— {st.brand}</span></div>
                          <div style={{ fontSize: 11.5, color: '#8B9098', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{st.styleName}</div>
                        </div>
                        <span className="badge badge-neutral">{st.skuCount} SKUs</span>
                      </div>
                    ))}
                  </div>
                )}

                {results.skus?.length > 0 && (
                  <div>
                    <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.12em', color: '#8B9098', padding: '4px 8px' }}>SKUs</div>
                    {results.skus.map((sk) => (
                      <div
                        key={sk._id}
                        onClick={() => {
                          setShowDropdown(false);
                          if (sk.styleRef?._id) navigate(`/product/${sk.styleRef._id}`);
                          else navigate(`/skus?q=${encodeURIComponent(sk.skuCode)}`);
                        }}
                        style={{
                          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                          padding: '7px 8px', borderRadius: 6, cursor: 'pointer'
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.background = '#F3F1EC'}
                        onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                      >
                        <div>
                          <div className="mono" style={{ fontSize: 12.5, fontWeight: 600 }}>{sk.skuCode}</div>
                          <div style={{ fontSize: 11.5, color: '#555961' }}>{sk.sellerSkuCode} • {sk.colour} • Size {sk.size}</div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span className="badge badge-blue">₹{sk.mrp || 0}</span>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            style={{ padding: '2px 7px', fontSize: 11 }}
                            onClick={(e) => {
                              e.stopPropagation();
                              setShowDropdown(false);
                              navigate(`/label-studio?sku=${encodeURIComponent(sk.skuCode)}`);
                            }}
                          >
                            Label Studio
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div ref={profileRef} style={{ position: 'relative' }}>
              <button
                className="btn btn-outline btn-sm"
                onClick={() => setProfileOpen((v) => !v)}
                title={user?.email || 'Profile'}
              >
                <User size={14} /> {user?.fullName || user?.username || 'Profile'}
              </button>

              {profileOpen && (
                <div
                  className="card card-pad"
                  style={{
                    position: 'absolute',
                    top: '115%',
                    right: 0,
                    width: 280,
                    zIndex: 80,
                    boxShadow: 'var(--shadow-md)',
                    padding: 16
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>Account Profile</div>
                    <span className={`badge ${isAdmin ? 'badge-blue' : 'badge-neutral'}`}>
                      {isAdmin ? 'Admin' : 'User'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 7, fontSize: 12.5, paddingBottom: 12, borderBottom: '1px solid var(--border-subtle)' }}>
                    <div><span style={{ color: 'var(--text-muted)' }}>Name:</span> <strong>{user?.fullName || '—'}</strong></div>
                    <div><span style={{ color: 'var(--text-muted)' }}>Username:</span> <span className="mono">{user?.username || '—'}</span></div>
                    <div><span style={{ color: 'var(--text-muted)' }}>Email:</span> <span>{user?.email || '—'}</span></div>
                    <div><span style={{ color: 'var(--text-muted)' }}>Role:</span> <span className="mono">{user?.role || '—'}</span></div>
                    {user?.lastLogin && (
                      <div><span style={{ color: 'var(--text-muted)' }}>Last Login:</span> <span>{new Date(user.lastLogin).toLocaleString()}</span></div>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                    {isAdmin && (
                      <button
                        className="btn btn-outline btn-sm"
                        style={{ flex: 1 }}
                        onClick={() => { setProfileOpen(false); navigate('/settings'); }}
                      >
                        <Settings size={13} /> Settings
                      </button>
                    )}
                    <button
                      className="btn btn-outline btn-sm"
                      style={{ flex: 1, color: 'var(--status-danger)' }}
                      onClick={() => { setProfileOpen(false); logout(); navigate('/login'); }}
                    >
                      <LogOut size={13} /> Sign Out
                    </button>
                  </div>
                </div>
              )}
            </div>

            {isAdmin && (
              <button className="btn btn-blue btn-sm" onClick={() => navigate('/settings')}>
                <Settings size={14} /> Settings
              </button>
            )}
          </div>
        </header>

        <main className="page-content">
          <Outlet />
        </main>
      </div>

      {scannerOpen && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(20,21,23,0.65)', zIndex: 100,
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20
        }}>
          <div className="card card-pad" style={{ maxWidth: 420, width: '100%' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ fontSize: 16, fontWeight: 700 }}>Barcode Scan Lookup</h3>
              <button className="btn btn-sm btn-outline" onClick={() => setScannerOpen(false)}><X size={14} /></button>
            </div>
            <p style={{ fontSize: 13, color: '#555961', marginBottom: 12 }}>
              Use a USB/Bluetooth barcode scanner or enter a scanned barcode value below to jump directly to the SKU.
            </p>
            <form onSubmit={(e) => {
              e.preventDefault();
              setScannerOpen(false);
              setShowDropdown(true);
            }}>
              <input
                className="input"
                autoFocus
                style={{ width: '100%', marginBottom: 12 }}
                placeholder="Scan or type barcode (e.g. RDSTTRSR152253771)"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>Lookup Barcode</button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
