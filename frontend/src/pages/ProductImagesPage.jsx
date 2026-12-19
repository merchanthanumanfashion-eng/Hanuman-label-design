import React, { useEffect, useState } from 'react';
import {
  UploadCloud,
  RefreshCw,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  Clock,
  History,
  Image as ImageIcon,
  Search,
  Play,
  X,
} from 'lucide-react';
import api, { optimizeCloudinaryUrl } from '../services/api';
import ColourSwatch from '../components/ColourSwatch';
import { useAuth } from '../contexts/AuthContext';

const STATUS_BADGE = {
  synced: { label: 'Synced', bg: '#DCFCE7', color: '#166534' },
  pending: { label: 'Pending', bg: '#FEF3C7', color: '#92400E' },
  failed: { label: 'Failed', bg: '#FEE2E2', color: '#991B1B' },
  missing_style_id: { label: 'Missing Style ID', bg: '#F3F4F6', color: '#374151' },
};

export default function ProductImagesPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [activeTab, setActiveTab] = useState('sync');
  const [images, setImages] = useState([]);
  const [brands, setBrands] = useState([]);
  const [brand, setBrand] = useState('');
  const [loadingGallery, setLoadingGallery] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // Sync dashboard state
  const [dashboard, setDashboard] = useState({
    stats: { totalProducts: 0, imagesSynced: 0, imagesPending: 0, failedSync: 0, missingStyleIds: 0 },
    myntraConfigured: false,
    cloudinaryConfigured: false,
    filters: { brands: [], colours: [] },
    items: [],
    unmatchedRecords: [],
    pagination: { total: 0, page: 1, limit: 50 },
  });
  const [loadingSync, setLoadingSync] = useState(true);
  const [styleIdFilter, setStyleIdFilter] = useState('');
  const [brandFilter, setBrandFilter] = useState('');
  const [articleFilter, setArticleFilter] = useState('');
  const [colourFilter, setColourFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);

  const [uploadingSheet, setUploadingSheet] = useState(false);
  const [syncingMode, setSyncingMode] = useState('');
  const [banner, setBanner] = useState(null);
  const [showHistory, setShowHistory] = useState(false);
  const [historyLogs, setHistoryLogs] = useState([]);

  const loadGallery = () => {
    setLoadingGallery(true);
    api
      .get('/images', { params: { brand: brand || undefined, limit: 80 } })
      .then((res) => setImages(res.data.images || []))
      .catch(console.error)
      .finally(() => setLoadingGallery(false));
  };

  const loadSyncDashboard = () => {
    setLoadingSync(true);
    api
      .get('/images/sync/dashboard', {
        params: {
          styleId: styleIdFilter || undefined,
          brand: brandFilter || undefined,
          articleNumber: articleFilter || undefined,
          colour: colourFilter || undefined,
          syncStatus: statusFilter || undefined,
          limit: 100,
        },
      })
      .then((res) => {
        setDashboard(res.data);
        setSelectedIds([]);
      })
      .catch((err) => {
        setBanner({ type: 'error', text: err.response?.data?.error || 'Failed to load sync dashboard' });
      })
      .finally(() => setLoadingSync(false));
  };

  const loadHistory = () => {
    api
      .get('/images/sync/history')
      .then((res) => setHistoryLogs(res.data.logs || []))
      .catch(console.error);
  };

  useEffect(() => {
    api.get('/catalog/filters').then((r) => setBrands(r.data.brands || [])).catch(() => {});
  }, []);

  useEffect(() => {
    if (activeTab === 'gallery') loadGallery();
  }, [activeTab, brand]);

  useEffect(() => {
    if (activeTab === 'sync') loadSyncDashboard();
  }, [activeTab, styleIdFilter, brandFilter, articleFilter, colourFilter, statusFilter]);

  const handleUploadPhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const styleCode = prompt('Enter Style Code (e.g. MT-HAR-ZP):') || '';
    const colour = prompt('Enter Colour (e.g. CRM):') || '';
    const formData = new FormData();
    formData.append('image', file);
    formData.append('brand', brand || 'MAST & HARBOUR');
    formData.append('styleCode', styleCode);
    formData.append('colour', colour);
    setUploadingPhoto(true);
    try {
      await api.post('/images/upload', formData);
      loadGallery();
    } catch (err) {
      alert(err.response?.data?.error || 'Upload failed');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSheetUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const formData = new FormData();
    formData.append('file', file);
    setUploadingSheet(true);
    setBanner(null);
    try {
      const res = await api.post('/images/sync/upload-sheet', formData);
      const d = res.data;
      setBanner({
        type: 'success',
        text: `Imported ${d.parsedCount} unique products from ${d.sheetCount} sheet(s) (${d.skippedNullRows} null/empty rows removed, ${d.missingStyleIdsCount} missing Style IDs).`,
      });
      loadSyncDashboard();
    } catch (err) {
      setBanner({ type: 'error', text: err.response?.data?.error || 'Failed to upload Myntra listing sheet' });
    } finally {
      setUploadingSheet(false);
    }
  };

  const handleRunSync = async (mode) => {
    if (mode === 'selected' && selectedIds.length === 0) {
      setBanner({ type: 'error', text: 'Select at least one product row to sync.' });
      return;
    }
    setSyncingMode(mode);
    setBanner(null);
    try {
      const res = await api.post('/images/sync/run', {
        mode,
        itemIds: mode === 'selected' ? selectedIds : undefined,
      });
      const job = res.data.job;
      setBanner({
        type: job.failedSync > 0 ? 'warning' : 'success',
        text: `Sync ${job.jobCode} finished: ${job.imagesSynced} synced, ${job.failedSync} failed, ${job.missingStyleIds} missing Style IDs.`,
      });
      loadSyncDashboard();
      if (showHistory) loadHistory();
    } catch (err) {
      setBanner({ type: 'error', text: err.response?.data?.error || 'Image sync failed' });
      loadSyncDashboard();
    } finally {
      setSyncingMode('');
    }
  };

  const toggleSelectAll = (checked) => {
    if (checked) {
      setSelectedIds(dashboard.items.map((item) => item._id));
    } else {
      setSelectedIds([]);
    }
  };

  const toggleRow = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const { stats } = dashboard;

  return (
    <div>
      <div className="editorial-header">
        <div>
          <div className="editorial-kicker">Visual Assets &amp; Myntra Sync</div>
          <h1 className="editorial-title">Product Images</h1>
          <p className="editorial-subtitle">
            Automatic Myntra Partner API image synchronization to Cloudinary &amp; MongoDB, plus garment asset gallery.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <button
            type="button"
            className={`btn ${activeTab === 'sync' ? 'btn-primary' : ''}`}
            onClick={() => setActiveTab('sync')}
          >
            <RefreshCw size={15} /> Myntra Sync Dashboard
          </button>
          <button
            type="button"
            className={`btn ${activeTab === 'gallery' ? 'btn-primary' : ''}`}
            onClick={() => setActiveTab('gallery')}
          >
            <ImageIcon size={15} /> Gallery Assets
          </button>
        </div>
      </div>

      {activeTab === 'sync' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Integration Status & Banner */}
          <div className="card card-pad" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center', fontSize: 13 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: dashboard.cloudinaryConfigured ? '#16A34A' : '#DC2626' }} />
                Cloudinary: <strong>{dashboard.cloudinaryConfigured ? 'Connected' : 'Not Configured'}</strong>
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: dashboard.myntraConfigured ? '#16A34A' : '#D97706' }} />
                Myntra Partner API: <strong>{dashboard.myntraConfigured ? 'Configured' : 'Awaiting API Credentials in backend/.env'}</strong>
              </span>
            </div>

            {isAdmin && (
              <label className="btn btn-primary" style={{ cursor: 'pointer' }}>
                <FileSpreadsheet size={15} /> {uploadingSheet ? 'Parsing Excel...' : 'Upload Myntra Listing Sheet (.xlsx)'}
                <input type="file" accept=".xlsx,.xls" hidden onChange={handleSheetUpload} disabled={uploadingSheet} />
              </label>
            )}
          </div>

          {banner && (
            <div
              className="card card-pad"
              style={{
                borderLeft: `4px solid ${banner.type === 'error' ? '#DC2626' : banner.type === 'warning' ? '#D97706' : '#16A34A'}`,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <span style={{ fontSize: 13.5 }}>{banner.text}</span>
              <button type="button" onClick={() => setBanner(null)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
                <X size={16} />
              </button>
            </div>
          )}

          {/* KPI Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
            <div className="card card-pad">
              <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>Total Products</div>
              <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4 }}>{stats.totalProducts}</div>
            </div>
            <div className="card card-pad">
              <div style={{ fontSize: 11, color: '#166534', textTransform: 'uppercase', fontWeight: 700 }}>Images Synced</div>
              <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4, color: '#166534' }}>{stats.imagesSynced}</div>
            </div>
            <div className="card card-pad">
              <div style={{ fontSize: 11, color: '#92400E', textTransform: 'uppercase', fontWeight: 700 }}>Images Pending</div>
              <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4, color: '#92400E' }}>{stats.imagesPending}</div>
            </div>
            <div className="card card-pad">
              <div style={{ fontSize: 11, color: '#991B1B', textTransform: 'uppercase', fontWeight: 700 }}>Failed Sync</div>
              <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4, color: '#991B1B' }}>{stats.failedSync}</div>
            </div>
            <div className="card card-pad">
              <div style={{ fontSize: 11, color: '#374151', textTransform: 'uppercase', fontWeight: 700 }}>Missing Style IDs</div>
              <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4 }}>{stats.missingStyleIds}</div>
            </div>
          </div>

          {/* Sync Controls */}
          <div className="card card-pad" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {isAdmin && (
                <>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={Boolean(syncingMode)}
                    onClick={() => handleRunSync('all')}
                  >
                    <Play size={14} /> {syncingMode === 'all' ? 'Syncing...' : 'Sync All Images'}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={Boolean(syncingMode) || selectedIds.length === 0}
                    onClick={() => handleRunSync('selected')}
                  >
                    <CheckCircle2 size={14} /> {syncingMode === 'selected' ? 'Syncing...' : `Sync Selected (${selectedIds.length})`}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={Boolean(syncingMode)}
                    onClick={() => handleRunSync('missing')}
                  >
                    <Clock size={14} /> {syncingMode === 'missing' ? 'Re-Syncing...' : 'Re-Sync Missing Images'}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={Boolean(syncingMode)}
                    onClick={() => handleRunSync('refresh')}
                  >
                    <RefreshCw size={14} /> {syncingMode === 'refresh' ? 'Refreshing...' : 'Refresh Images'}
                  </button>
                </>
              )}
            </div>

            <button
              type="button"
              className="btn"
              onClick={() => {
                setShowHistory((v) => !v);
                loadHistory();
              }}
            >
              <History size={14} /> View Sync History
            </button>
          </div>

          {/* Search & Filters */}
          <div className="card card-pad" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
            <div style={{ position: 'relative' }}>
              <Search size={14} style={{ position: 'absolute', left: 10, top: 11, color: 'var(--text-muted)' }} />
              <input
                className="input"
                style={{ paddingLeft: 30, width: '100%' }}
                placeholder="Search Style ID..."
                value={styleIdFilter}
                onChange={(e) => setStyleIdFilter(e.target.value)}
              />
            </div>
            <select className="select" value={brandFilter} onChange={(e) => setBrandFilter(e.target.value)}>
              <option value="">All Brands</option>
              {dashboard.filters.brands.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
            <input
              className="input"
              placeholder="Article Number (SKU Code)..."
              value={articleFilter}
              onChange={(e) => setArticleFilter(e.target.value)}
            />
            <select className="select" value={colourFilter} onChange={(e) => setColourFilter(e.target.value)}>
              <option value="">All Colours</option>
              {dashboard.filters.colours.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select className="select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">All Sync Statuses</option>
              <option value="synced">Synced</option>
              <option value="pending">Pending</option>
              <option value="failed">Failed</option>
              <option value="missing_style_id">Missing Style ID</option>
            </select>
          </div>

          {/* Sync History Panel */}
          {showHistory && (
            <div className="card card-pad">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <h3 style={{ margin: 0, fontSize: 15 }}>Sync History</h3>
                <button type="button" className="btn" onClick={() => setShowHistory(false)}>Close</button>
              </div>
              {historyLogs.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No sync jobs recorded yet.</div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border-subtle)', textAlign: 'left' }}>
                        <th style={{ padding: '8px 6px' }}>Job Code</th>
                        <th style={{ padding: '8px 6px' }}>Mode</th>
                        <th style={{ padding: '8px 6px' }}>Status</th>
                        <th style={{ padding: '8px 6px' }}>Total</th>
                        <th style={{ padding: '8px 6px' }}>Synced</th>
                        <th style={{ padding: '8px 6px' }}>Failed</th>
                        <th style={{ padding: '8px 6px' }}>Missing ID</th>
                        <th style={{ padding: '8px 6px' }}>Started</th>
                      </tr>
                    </thead>
                    <tbody>
                      {historyLogs.map((log) => (
                        <tr key={log._id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                          <td className="mono" style={{ padding: '8px 6px' }}>{log.jobCode}</td>
                          <td style={{ padding: '8px 6px', textTransform: 'capitalize' }}>{log.mode}</td>
                          <td style={{ padding: '8px 6px', textTransform: 'capitalize' }}>{log.status}</td>
                          <td style={{ padding: '8px 6px' }}>{log.totalProducts}</td>
                          <td style={{ padding: '8px 6px', color: '#166534' }}>{log.imagesSynced}</td>
                          <td style={{ padding: '8px 6px', color: '#991B1B' }}>{log.failedSync}</td>
                          <td style={{ padding: '8px 6px' }}>{log.missingStyleIds}</td>
                          <td style={{ padding: '8px 6px' }}>{new Date(log.createdAt).toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Product Sync Table */}
          <div className="card" style={{ overflowX: 'auto' }}>
            {loadingSync ? (
              <div style={{ padding: 40, textAlign: 'center' }}>Loading Myntra sync records...</div>
            ) : dashboard.items.length === 0 ? (
              <div style={{ padding: 48, textAlign: 'center', color: 'var(--text-muted)' }}>
                No listing records found. Upload your Myntra Listing Sheet (.xlsx) to begin.
              </div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-subtle)', textAlign: 'left', background: '#FAF9F6' }}>
                    <th style={{ padding: '10px 12px', width: 32 }}>
                      <input
                        type="checkbox"
                        checked={selectedIds.length > 0 && selectedIds.length === dashboard.items.length}
                        onChange={(e) => toggleSelectAll(e.target.checked)}
                      />
                    </th>
                    <th style={{ padding: '10px 12px' }}>Style ID</th>
                    <th style={{ padding: '10px 12px' }}>Brand</th>
                    <th style={{ padding: '10px 12px' }}>Article / Seller SKU</th>
                    <th style={{ padding: '10px 12px' }}>Colour</th>
                    <th style={{ padding: '10px 12px' }}>Images</th>
                    <th style={{ padding: '10px 12px' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {dashboard.items.map((item) => {
                    const badge = STATUS_BADGE[item.syncStatus] || STATUS_BADGE.pending;
                    return (
                      <tr key={item._id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                        <td style={{ padding: '10px 12px' }}>
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(item._id)}
                            onChange={() => toggleRow(item._id)}
                          />
                        </td>
                        <td className="mono" style={{ padding: '10px 12px', fontWeight: 700 }}>
                          {item.styleId || <span style={{ color: '#991B1B' }}>MISSING</span>}
                        </td>
                        <td style={{ padding: '10px 12px', fontWeight: 600 }}>{item.brand}</td>
                        <td style={{ padding: '10px 12px' }}>
                          <div className="mono" style={{ fontSize: 12 }}>{item.articleNumber || '—'}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{item.sellerSku || ''}</div>
                        </td>
                        <td style={{ padding: '10px 12px' }}>
                          <ColourSwatch colour={item.colour || 'UNSPECIFIED'} size={11} />
                        </td>
                        <td style={{ padding: '10px 12px' }}>
                          {item.cloudinaryUrls?.length > 0 ? (
                            <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                              {item.cloudinaryUrls.slice(0, 3).map((u, idx) => (
                                <img
                                  key={idx}
                                  src={optimizeCloudinaryUrl(u, 100)}
                                  alt={item.styleId}
                                  loading="lazy"
                                  style={{ width: 34, height: 42, objectFit: 'cover', borderRadius: 4, border: '1px solid #E5E7EB' }}
                                />
                              ))}
                              {item.cloudinaryUrls.length > 3 && (
                                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>+{item.cloudinaryUrls.length - 3}</span>
                              )}
                            </div>
                          ) : (
                            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>0 synced</span>
                          )}
                        </td>
                        <td style={{ padding: '10px 12px' }}>
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '3px 8px',
                              borderRadius: 999,
                              fontSize: 11,
                              fontWeight: 700,
                              background: badge.bg,
                              color: badge.color,
                            }}
                          >
                            {badge.label}
                          </span>
                          {(item.lastError || item.unmatchedReason) && (
                            <div style={{ fontSize: 11, color: '#991B1B', marginTop: 4, maxWidth: 240 }}>
                              {item.lastError || item.unmatchedReason}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* Unmatched / Missing Style IDs Report */}
          {dashboard.unmatchedRecords?.length > 0 && (
            <div className="card card-pad">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                <AlertTriangle size={16} color="#D97706" />
                <h3 style={{ margin: 0, fontSize: 15 }}>Unmatched &amp; Missing Style ID Records ({dashboard.unmatchedRecords.length})</h3>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-subtle)', textAlign: 'left' }}>
                      <th style={{ padding: '6px 8px' }}>Style ID</th>
                      <th style={{ padding: '6px 8px' }}>Brand</th>
                      <th style={{ padding: '6px 8px' }}>Article Number</th>
                      <th style={{ padding: '6px 8px' }}>Seller SKU</th>
                      <th style={{ padding: '6px 8px' }}>Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dashboard.unmatchedRecords.slice(0, 25).map((rec) => (
                      <tr key={rec._id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                        <td className="mono" style={{ padding: '6px 8px' }}>{rec.styleId || '—'}</td>
                        <td style={{ padding: '6px 8px' }}>{rec.brand}</td>
                        <td className="mono" style={{ padding: '6px 8px' }}>{rec.articleNumber || '—'}</td>
                        <td style={{ padding: '6px 8px' }}>{rec.sellerSku || '—'}</td>
                        <td style={{ padding: '6px 8px', color: '#991B1B' }}>{rec.unmatchedReason || rec.lastError}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div>
          <div style={{ display: 'flex', gap: 10, marginBottom: 16, justifyContent: 'flex-end' }}>
            <select className="select" value={brand} onChange={(e) => setBrand(e.target.value)}>
              <option value="">All Brands</option>
              {brands.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
            {isAdmin && (
              <label className="btn btn-primary" style={{ cursor: 'pointer' }}>
                <UploadCloud size={15} /> {uploadingPhoto ? 'Uploading...' : 'Upload Photo'}
                <input type="file" accept="image/*" hidden onChange={handleUploadPhoto} />
              </label>
            )}
          </div>

          {loadingGallery ? (
            <div style={{ padding: 40 }}>Loading product photography...</div>
          ) : images.length === 0 ? (
            <div className="card card-pad" style={{ textAlign: 'center', padding: 48 }}>
              No product photographs found for this filter.
            </div>
          ) : (
            <div className="grid-catalogue">
              {images.map((im) => (
                <div key={im._id} className="card" style={{ overflow: 'hidden' }}>
                  <div style={{ height: 240, background: '#EFECE5' }}>
                    <img
                      src={optimizeCloudinaryUrl(im.thumbnailUrl || im.urlPath, 400)}
                      alt={im.originalFilename}
                      loading="lazy"
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  </div>
                  <div className="card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--accent-blue)' }}>{im.brand}</span>
                      <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {im.width}×{im.height}
                      </span>
                    </div>
                    <div className="mono" style={{ fontSize: 13, fontWeight: 700 }}>
                      {im.styleId || im.styleCode || 'Unlinked'}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <ColourSwatch colour={im.colour || 'UNSPECIFIED'} size={11} />
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{im.originalFilename}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
