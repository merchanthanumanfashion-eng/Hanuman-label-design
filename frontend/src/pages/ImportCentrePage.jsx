import React, { useEffect, useRef, useState } from 'react';
import {
  UploadCloud,
  Download,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  FileSpreadsheet,
  Search,
  Eye,
  X,
  Database,
  Layers,
  Image as ImageIcon,
  Sparkles,
} from 'lucide-react';
import { io } from 'socket.io-client';
import api, { BACKEND_URL, resolveAssetUrl, optimizeCloudinaryUrl } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import ColourSwatch from '../components/ColourSwatch';

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function ImportCentrePage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const fileInputRef = useRef(null);

  const [overview, setOverview] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [progress, setProgress] = useState(null);
  const [running, setRunning] = useState(false);
  const [banner, setBanner] = useState(null);

  // Drag & drop + Excel Preview state
  const [dragActive, setDragActive] = useState(false);
  const [stagedFile, setStagedFile] = useState(null);
  const [previewData, setPreviewData] = useState(null);
  const [selectedSheetIdx, setSelectedSheetIdx] = useState(0);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Product listing state
  const [products, setProducts] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 25, pages: 1 });
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [searchQ, setSearchQ] = useState('');
  const [brandFilter, setBrandFilter] = useState('');
  const [colourFilter, setColourFilter] = useState('');
  const [sizeFilter, setSizeFilter] = useState('');
  const [missingImgOnly, setMissingImgOnly] = useState(false);
  const [page, setPage] = useState(1);

  // Modals
  const [imageModal, setImageModal] = useState(null);
  const [detailModal, setDetailModal] = useState(null);

  const loadOverviewAndJobs = () => {
    api.get('/imports/overview').then((r) => setOverview(r.data)).catch(() => {});
    api.get('/imports/jobs').then((r) => setJobs(r.data.jobs || [])).catch(() => {});
  };

  const loadProducts = (targetPage = page) => {
    setLoadingProducts(true);
    api
      .get('/imports/products', {
        params: {
          q: searchQ || undefined,
          brand: brandFilter || undefined,
          colour: colourFilter || undefined,
          size: sizeFilter || undefined,
          missingImage: missingImgOnly ? 'true' : undefined,
          page: targetPage,
          limit: 25,
        },
      })
      .then((r) => {
        setProducts(r.data.items || []);
        setPagination(r.data.pagination || { total: 0, page: 1, limit: 25, pages: 1 });
        setSelectedIds([]);
      })
      .catch(() => {})
      .finally(() => setLoadingProducts(false));
  };

  useEffect(() => {
    loadOverviewAndJobs();
    const socket = BACKEND_URL ? io(BACKEND_URL) : io();
    socket.on('import:progress', (data) => {
      setProgress(data);
      if (data.percent >= 100) {
        setRunning(false);
        loadOverviewAndJobs();
        loadProducts(1);
      }
    });
    return () => socket.disconnect();
  }, []);

  useEffect(() => {
    setPage(1);
    loadProducts(1);
  }, [searchQ, brandFilter, colourFilter, sizeFilter, missingImgOnly]);

  const handleFileSelected = async (file) => {
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (!['xlsx', 'xls'].includes(ext)) {
      setBanner({ type: 'error', text: 'Please select a valid .xlsx or .xls Excel workbook.' });
      return;
    }

    setStagedFile(file);
    setPreviewLoading(true);
    setBanner(null);
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await api.post('/imports/preview', fd);
      setPreviewData(res.data);
      setSelectedSheetIdx(0);
    } catch (err) {
      setBanner({ type: 'error', text: err.response?.data?.error || 'Failed to preview Excel workbook.' });
      setStagedFile(null);
      setPreviewData(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!stagedFile) return;
    const fd = new FormData();
    fd.append('file', stagedFile);
    fd.append('clearExisting', 'false');
    setRunning(true);
    setBanner(null);
    setProgress({ percent: 8, phase: `Uploading ${stagedFile.name}...` });
    try {
      const res = await api.post('/imports/upload', fd, {
        onUploadProgress: (evt) => {
          if (evt.total) {
            const pct = Math.min(20, Math.round((evt.loaded / evt.total) * 20));
            setProgress({ percent: pct, phase: `Uploading ${stagedFile.name} (${pct}%)` });
          }
        },
      });
      const job = res.data.job;
      setBanner({
        type: 'success',
        text: `Imported "${job.filename}" safely — added/updated ${job.summary?.totalStyles || 0} style(s) and ${job.summary?.totalSkus || 0} SKU(s). Existing styles were kept untouched.`,
      });
      setStagedFile(null);
      setPreviewData(null);
      loadOverviewAndJobs();
      loadProducts(1);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err.response?.data?.error || 'Import failed. Previous active master dataset remains unchanged.',
      });
    } finally {
      setRunning(false);
    }
  };

  const handleExportProducts = async () => {
    try {
      const res = await api.get('/imports/products/export', {
        params: {
          q: searchQ || undefined,
          brand: brandFilter || undefined,
          colour: colourFilter || undefined,
          size: sizeFilter || undefined,
        },
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'Active_Master_Products.xlsx';
      link.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setBanner({ type: 'error', text: 'Failed to export product listing.' });
    }
  };

  const activeMaster = overview?.activeMaster;
  const kpis = overview?.kpis || {};
  const token = localStorage.getItem('threadstock_token');
  const activeSheet = previewData?.sheets?.[selectedSheetIdx];

  const kpiCards = [
    ['Total Files Processed', kpis.totalFilesProcessed ?? 0],
    ['Successful Imports', kpis.successfulImports ?? 0],
    ['Failed Imports', kpis.failedImports ?? 0],
    ['Total Brands', kpis.totalBrands ?? 0],
    ['Unique Styles', kpis.totalStyles ?? 0],
    ['Unique SKUs', kpis.totalSkus ?? 0],
    ['Colours', kpis.totalColours ?? 0],
    ['Sizes', kpis.totalSizes ?? 0],
    ['Photographs', kpis.totalImages ?? 0],
    ['LSDX Templates', kpis.totalLsdxTemplates ?? 0],
    ['Duplicates', kpis.duplicateRecords ?? 0],
    ['Missing Images', kpis.missingImages ?? 0],
    ['Unmatched Labels', kpis.unmatchedLabels ?? 0],
    ['Pending Myntra Sync', kpis.pendingMyntraSync ?? 0],
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Premium Header */}
      <div
        style={{
          borderRadius: 16,
          padding: '24px 28px',
          background: 'linear-gradient(115deg, #0F172A 0%, #1E1B4B 55%, #312E81 100%)',
          color: '#FFFFFF',
          boxShadow: '0 12px 30px rgba(15, 23, 42, 0.16)',
          border: '1px solid rgba(212, 175, 55, 0.28)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 14,
        }}
      >
        <div>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
              color: '#FDE68A',
              marginBottom: 8,
            }}
          >
            <Sparkles size={12} /> Intelligent Master Data Ingestion
          </div>
          <h1 style={{ fontFamily: 'var(--font-editorial)', fontSize: 30, fontWeight: 700, margin: 0 }}>
            Import Centre
          </h1>
          <p style={{ margin: '6px 0 0', fontSize: 13, color: '#CBD5E1' }}>
            Upload a full listing sheet or a small sheet with only new styles — new styles are added and matching styles are updated safely without deleting any existing product or photo.
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            className="btn"
            style={{
              background: 'linear-gradient(135deg, #2563EB, #4F46E5)',
              color: '#FFFFFF',
              border: 'none',
              boxShadow: '0 6px 16px rgba(37, 99, 235, 0.35)',
            }}
            onClick={() => fileInputRef.current?.click()}
            disabled={running}
          >
            <UploadCloud size={15} /> Choose Excel File
          </button>
        )}
      </div>

      {banner && (
        <div
          className="card card-pad"
          style={{
            borderLeft: `4px solid ${banner.type === 'error' ? '#DC2626' : '#16A34A'}`,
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

      {/* A. Excel Drag & Drop Upload + Preview */}
      {isAdmin && (
        <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) handleFileSelected(f);
            }}
          />

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const f = e.dataTransfer.files?.[0];
              if (f) handleFileSelected(f);
            }}
            onClick={() => !running && fileInputRef.current?.click()}
            style={{
              border: `2px dashed ${dragActive ? '#2563EB' : '#CBD5E1'}`,
              borderRadius: 12,
              padding: '28px 20px',
              textAlign: 'center',
              background: dragActive ? '#EFF6FF' : '#FAF9F5',
              cursor: running ? 'not-allowed' : 'pointer',
              transition: 'all 0.2s ease',
            }}
          >
            <FileSpreadsheet size={32} color="#2563EB" style={{ marginBottom: 8 }} />
            <div style={{ fontSize: 15, fontWeight: 700, color: '#111827' }}>
              {previewLoading
                ? 'Reading Excel workbook...'
                : stagedFile
                ? `${stagedFile.name} (${formatBytes(stagedFile.size)})`
                : 'Drag & drop your Excel Master Sheet (.xlsx / .xls) here'}
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>
              Or click to browse. Previous active data stays safe until the new workbook passes validation.
            </div>
          </div>

          {progress && running && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                <span>{progress.phase}</span>
                <span>{progress.percent}%</span>
              </div>
              <div style={{ height: 8, background: '#E2DFD7', borderRadius: 99, overflow: 'hidden' }}>
                <div style={{ width: `${progress.percent}%`, height: '100%', background: '#2563EB', transition: 'width 0.3s ease' }} />
              </div>
            </div>
          )}

          {previewData && (
            <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                  <span className="badge badge-blue">{previewData.validation.totalRows} Valid Rows</span>
                  <span className="badge badge-success">{previewData.validation.uniqueStyles} Unique Styles</span>
                  <span className="badge badge-neutral">{previewData.validation.uniqueSkus} Unique SKUs</span>
                  {previewData.validation.missingStyleIds > 0 && (
                    <span className="badge badge-warning">{previewData.validation.missingStyleIds} Missing Style IDs</span>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <select
                    className="select"
                    value={selectedSheetIdx}
                    onChange={(e) => setSelectedSheetIdx(Number(e.target.value))}
                  >
                    {previewData.sheets.map((s, idx) => (
                      <option key={s.name} value={idx}>
                        {s.name} ({s.rowCount} rows)
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      setStagedFile(null);
                      setPreviewData(null);
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-blue btn-sm"
                    disabled={running}
                    onClick={handleConfirmImport}
                  >
                    <CheckCircle2 size={14} /> {running ? 'Importing...' : 'Confirm Import & Activate'}
                  </button>
                </div>
              </div>

              {activeSheet && activeSheet.sampleRows.length > 0 && (
                <div className="table-wrap" style={{ maxHeight: 230, overflow: 'auto' }}>
                  <table className="data-table">
                    <thead>
                      <tr>
                        {activeSheet.headers.slice(0, 10).map((h, i) => (
                          <th key={i}>{h || `Col ${i + 1}`}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {activeSheet.sampleRows.slice(0, 6).map((row, rIdx) => (
                        <tr key={rIdx}>
                          {activeSheet.headers.slice(0, 10).map((_, cIdx) => (
                            <td key={cIdx} style={{ fontSize: 12 }}>
                              {String(row[cIdx] ?? '')}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* B. Active Master File */}
      <div className="card card-pad">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
          <div>
            <span className="badge badge-success">
              <CheckCircle2 size={12} /> Active Master Dataset
            </span>
            <h2 style={{ fontSize: 19, fontWeight: 700, margin: '6px 0 0' }}>
              {activeMaster ? activeMaster.filename : 'No active master workbook'}
              {activeMaster?.jobId && (
                <span className="mono" style={{ fontSize: 12.5, color: 'var(--text-muted)', marginLeft: 8 }}>
                  ({activeMaster.jobId})
                </span>
              )}
            </h2>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {activeMaster && (
              <>
                <a href={resolveAssetUrl(`/api/imports/jobs/${activeMaster.jobId}/report?token=${token}`)} className="btn btn-outline btn-sm">
                  <Download size={13} /> JSON Report
                </a>
                <a href={resolveAssetUrl(`/api/imports/jobs/${activeMaster.jobId}/report?format=csv&token=${token}`)} className="btn btn-outline btn-sm">
                  <Download size={13} /> Error CSV
                </a>
              </>
            )}
            {isAdmin && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => fileInputRef.current?.click()}>
                <RefreshCw size={13} /> Add / Update Excel
              </button>
            )}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, fontSize: 12.5 }}>
          <div style={{ padding: '10px 12px', background: '#FAF9F5', borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
            <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>Uploaded Date</div>
            <div style={{ fontWeight: 600, marginTop: 2 }}>
              {activeMaster?.createdAt ? new Date(activeMaster.createdAt).toLocaleString() : '—'}
            </div>
          </div>
          <div style={{ padding: '10px 12px', background: '#FAF9F5', borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
            <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>Total Rows</div>
            <div style={{ fontWeight: 700, marginTop: 2 }}>{(activeMaster?.summary?.totalRowsRead ?? kpis.totalSkus ?? 0).toLocaleString()}</div>
          </div>
          <div style={{ padding: '10px 12px', background: '#FAF9F5', borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
            <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>Total Styles</div>
            <div style={{ fontWeight: 700, marginTop: 2 }}>{(kpis.totalStyles ?? 0).toLocaleString()}</div>
          </div>
          <div style={{ padding: '10px 12px', background: '#FAF9F5', borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
            <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>Total SKUs</div>
            <div style={{ fontWeight: 700, marginTop: 2 }}>{(kpis.totalSkus ?? 0).toLocaleString()}</div>
          </div>
          <div style={{ padding: '10px 12px', background: '#FAF9F5', borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
            <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>Successful Records</div>
            <div style={{ fontWeight: 700, color: '#166534', marginTop: 2 }}>{(kpis.successfulImports ?? 0).toLocaleString()}</div>
          </div>
          <div style={{ padding: '10px 12px', background: '#FAF9F5', borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
            <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>Last Updated</div>
            <div style={{ fontWeight: 600, marginTop: 2 }}>
              {activeMaster?.completedAt ? new Date(activeMaster.completedAt).toLocaleString() : '—'}
            </div>
          </div>
        </div>
      </div>

      {/* C. 14 Import Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
        {kpiCards.map(([label, val]) => (
          <div key={label} className="card card-pad" style={{ padding: '14px 16px' }}>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>{label}</div>
            <div style={{ fontSize: 24, fontWeight: 700, marginTop: 4 }}>{Number(val || 0).toLocaleString()}</div>
          </div>
        ))}
      </div>

      {/* D. Active Master Product Listing */}
      <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>Active Master Product Listing ({pagination.total.toLocaleString()})</h3>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Synced from the latest active Excel master workbook</div>
          </div>

          <button type="button" className="btn btn-outline btn-sm" onClick={handleExportProducts}>
            <Download size={14} /> Export Excel
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, alignItems: 'center' }}>
          <div style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: 11, color: 'var(--text-muted)' }} />
            <input
              className="input"
              style={{ paddingLeft: 30, width: '100%' }}
              placeholder="Search Style ID, Seller SKU..."
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
            />
          </div>
          <select className="select" value={brandFilter} onChange={(e) => setBrandFilter(e.target.value)}>
            <option value="">All Brands</option>
            {(overview?.filters?.brands || []).map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
          <select className="select" value={colourFilter} onChange={(e) => setColourFilter(e.target.value)}>
            <option value="">All Colours</option>
            {(overview?.filters?.colours || []).map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select className="select" value={sizeFilter} onChange={(e) => setSizeFilter(e.target.value)}>
            <option value="">All Sizes</option>
            {(overview?.filters?.sizes || []).map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
            <input type="checkbox" checked={missingImgOnly} onChange={(e) => setMissingImgOnly(e.target.checked)} />
            Missing Images Only
          </label>
        </div>

        <div className="table-wrap">
          {loadingProducts ? (
            <div style={{ padding: 36, textAlign: 'center', color: 'var(--text-muted)' }}>Loading active product listing...</div>
          ) : products.length === 0 ? (
            <div style={{ padding: 36, textAlign: 'center', color: 'var(--text-muted)' }}>No active products match the current filters.</div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: 32 }}>
                    <input
                      type="checkbox"
                      checked={selectedIds.length > 0 && selectedIds.length === products.length}
                      onChange={(e) => setSelectedIds(e.target.checked ? products.map((p) => p._id) : [])}
                    />
                  </th>
                  <th>#</th>
                  <th>Style ID</th>
                  <th>Seller SKU</th>
                  <th>Brand</th>
                  <th>Product Name</th>
                  <th>Image</th>
                  <th>Colour</th>
                  <th>Size</th>
                  <th>Total SKU</th>
                  <th>Myntra Details</th>
                  <th>Cloudinary</th>
                  <th>Sync Status</th>
                </tr>
              </thead>
              <tbody>
                {products.map((item, idx) => (
                  <tr key={item._id}>
                    <td>
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(item._id)}
                        onChange={() =>
                          setSelectedIds((prev) =>
                            prev.includes(item._id) ? prev.filter((x) => x !== item._id) : [...prev, item._id]
                          )
                        }
                      />
                    </td>
                    <td className="mono">{(pagination.page - 1) * pagination.limit + idx + 1}</td>
                    <td className="mono" style={{ fontWeight: 700 }}>{item.styleId}</td>
                    <td className="mono" style={{ fontSize: 12 }}>{item.sellerSkuCode || item.skuCode}</td>
                    <td style={{ fontWeight: 600 }}>{item.brand}</td>
                    <td style={{ maxWidth: 200 }}>{item.styleName}</td>
                    <td>
                      {item.primaryImage ? (
                        <img
                          src={optimizeCloudinaryUrl(item.primaryImage, 100)}
                          alt={item.styleId}
                          loading="lazy"
                          onClick={() => setImageModal(item)}
                          style={{ width: 36, height: 44, objectFit: 'cover', borderRadius: 4, cursor: 'pointer' }}
                        />
                      ) : (
                        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>None</span>
                      )}
                    </td>
                    <td><ColourSwatch colour={item.colour || 'UNSPECIFIED'} size={10} /></td>
                    <td><span className="badge badge-neutral">{item.size}</span></td>
                    <td className="mono">{item.totalSku}</td>
                    <td>
                      <button type="button" className="btn btn-sm btn-outline" onClick={() => setDetailModal(item)}>
                        <Eye size={12} /> View
                      </button>
                    </td>
                    <td>
                      <span className={`badge ${item.cloudinaryStatus === 'Stored' ? 'badge-success' : 'badge-warning'}`}>
                        {item.cloudinaryStatus}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${item.syncStatus === 'synced' ? 'badge-success' : item.syncStatus === 'failed' ? 'badge-danger' : 'badge-warning'}`}>
                        {item.syncStatus}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {pagination.pages > 1 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5 }}>
            <span style={{ color: 'var(--text-muted)' }}>
              Page {pagination.page} of {pagination.pages} ({pagination.total.toLocaleString()} items)
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                disabled={pagination.page <= 1}
                onClick={() => {
                  const p = pagination.page - 1;
                  setPage(p);
                  loadProducts(p);
                }}
              >
                Previous
              </button>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                disabled={pagination.page >= pagination.pages}
                onClick={() => {
                  const p = pagination.page + 1;
                  setPage(p);
                  loadProducts(p);
                }}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* E. Import History */}
      <div className="card card-pad">
        <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 12 }}>Import History</h3>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Job ID</th>
                <th>Excel Filename</th>
                <th>Upload Date</th>
                <th>Styles</th>
                <th>SKUs</th>
                <th>Success</th>
                <th>Failed</th>
                <th>Triggered By</th>
                <th>Download Report</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((j) => (
                <tr key={j._id}>
                  <td className="mono" style={{ fontSize: 12 }}>{j.jobId}</td>
                  <td style={{ fontWeight: 600 }}>
                    {j.filename}
                    {j.isActiveMaster && (
                      <span className="badge badge-blue" style={{ marginLeft: 8, fontSize: 10 }}>ACTIVE</span>
                    )}
                  </td>
                  <td style={{ fontSize: 12 }}>{new Date(j.createdAt).toLocaleString()}</td>
                  <td className="mono">{j.summary?.totalStyles || 0}</td>
                  <td className="mono">{j.summary?.totalSkus || 0}</td>
                  <td style={{ color: '#166534', fontWeight: 600 }}>{j.summary?.successfulImports || 0}</td>
                  <td style={{ color: '#991B1B', fontWeight: 600 }}>{j.summary?.failedImports || 0}</td>
                  <td>{j.triggeredBy}</td>
                  <td>
                    <a href={resolveAssetUrl(`/api/imports/jobs/${j.jobId}/report?format=csv&token=${token}`)} className="btn btn-sm btn-outline">
                      <Download size={12} /> CSV
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Product Image Preview Modal */}
      {imageModal && (
        <div
          onClick={() => setImageModal(null)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.7)', zIndex: 120, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
        >
          <div className="card card-pad" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 420, width: '100%' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <strong className="mono">{imageModal.styleId} — {imageModal.brand}</strong>
              <button type="button" className="btn btn-sm btn-outline" onClick={() => setImageModal(null)}><X size={14} /></button>
            </div>
            <img src={optimizeCloudinaryUrl(imageModal.primaryImage, 800)} alt={imageModal.styleId} style={{ width: '100%', borderRadius: 8, maxHeight: 420, objectFit: 'contain' }} />
          </div>
        </div>
      )}

      {/* Product Details Modal */}
      {detailModal && (
        <div
          onClick={() => setDetailModal(null)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.7)', zIndex: 120, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
        >
          <div className="card card-pad" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480, width: '100%', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>Myntra Product Details</h3>
              <button type="button" className="btn btn-sm btn-outline" onClick={() => setDetailModal(null)}><X size={14} /></button>
            </div>
            <div style={{ fontSize: 13, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div><strong>Style ID:</strong> <span className="mono">{detailModal.styleId}</span></div>
              <div><strong>Brand:</strong> {detailModal.brand}</div>
              <div><strong>Seller SKU:</strong> <span className="mono">{detailModal.sellerSkuCode}</span></div>
              <div><strong>SKU Code:</strong> <span className="mono">{detailModal.skuCode}</span></div>
              <div><strong>Colour:</strong> {detailModal.colour}</div>
              <div><strong>Size:</strong> {detailModal.size}</div>
              <div><strong>Category:</strong> {detailModal.category || '—'}</div>
              <div><strong>MRP:</strong> ₹{detailModal.mrp || 0}</div>
              <div><strong>Cloudinary:</strong> {detailModal.cloudinaryStatus}</div>
              <div><strong>Sync Status:</strong> {detailModal.syncStatus}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
