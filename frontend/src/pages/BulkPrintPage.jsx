import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Printer, UploadCloud, Download, RefreshCw, XCircle, CheckCircle2, FileSpreadsheet } from 'lucide-react';
import api, { resolveAssetUrl, cachedGet } from '../services/api';

const CATEGORIES = ['RK', 'SL', 'NS', 'JM', 'GR', 'OL'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export default function BulkPrintPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [brands, setBrands] = useState([]);
  const [selectedBrand, setSelectedBrand] = useState('');
  const [styleSearch, setStyleSearch] = useState('');
  const [availableSkus, setAvailableSkus] = useState([]);
  const [queueItems, setQueueItems] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('bulkPrintQueue') || '[]');
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const [unmatchedExcel, setUnmatchedExcel] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [printers, setPrinters] = useState([]);
  const [templateId, setTemplateId] = useState('');
  const [printerId, setPrinterId] = useState('');
  const [printJobs, setPrintJobs] = useState([]);
  const [printing, setPrinting] = useState(false);
  const [categoryCode, setCategoryCode] = useState('RK');
  const [bottomTab, setBottomTab] = useState('statement');

  const now = new Date();
  const [stmtCategory, setStmtCategory] = useState('ALL');
  const [stmtMonth, setStmtMonth] = useState(now.getMonth() + 1);
  const [stmtYear, setStmtYear] = useState(now.getFullYear());
  const [stmtDate, setStmtDate] = useState('');
  const [statement, setStatement] = useState(null);
  const [loadingStmt, setLoadingStmt] = useState(false);

  const loadJobs = () => {
    api.get('/labels/print-jobs').then((r) => setPrintJobs(r.data.jobs || [])).catch(() => {});
  };

  const loadStatement = () => {
    setLoadingStmt(true);
    api
      .get('/labels/statements', {
        params: {
          category: stmtCategory,
          month: stmtMonth,
          year: stmtYear,
          date: stmtDate || undefined
        }
      })
      .then((r) => setStatement(r.data))
      .catch(() => {})
      .finally(() => setLoadingStmt(false));
  };

  useEffect(() => {
    cachedGet('/catalog/filters').then((data) => setBrands(data.brands || [])).catch(() => {});
    api.get('/labels/templates', { params: { limit: 30 } }).then((r) => {
      setTemplates(r.data.templates || []);
      const def = r.data.templates?.find((t) => t.isDefault) || r.data.templates?.[0];
      if (def) setTemplateId(def._id);
    }).catch(() => {});
    cachedGet('/printers').then((data) => {
      setPrinters(data.printers || []);
      const def = data.printers?.find((p) => p.isDefault) || data.printers?.[0];
      if (def) setPrinterId(def._id);
    }).catch(() => {});
    loadJobs();
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('bulkPrintQueue', JSON.stringify(queueItems));
    } catch {
      // ignore storage quota errors
    }
  }, [queueItems]);

  useEffect(() => {
    const stylesParam = searchParams.get('styles');
    const skusParam = searchParams.get('skus');

    if (stylesParam) {
      const styleIds = stylesParam.split(',').map((s) => s.trim()).filter(Boolean);
      if (styleIds.length > 0) {
        Promise.all(
          styleIds.map((id) => api.get(`/catalog/styles/${id}`).then((r) => r.data).catch(() => null))
        ).then((results) => {
          const loadedSkus = [];
          for (const data of results) {
            if (!data?.skus) continue;
            for (const sk of data.skus) {
              loadedSkus.push({ ...sk, styleRef: sk.styleRef || data.style });
            }
          }
          if (loadedSkus.length > 0) {
            setQueueItems((prev) => {
              const map = new Map(prev.map((p) => [p._id, { ...p }]));
              for (const sk of loadedSkus) {
                if (!map.has(sk._id)) map.set(sk._id, { ...sk, quantity: 1 });
              }
              return Array.from(map.values());
            });
          }
        });
      }
    }

    if (skusParam) {
      const skuIds = skusParam.split(',').map((s) => s.trim()).filter(Boolean);
      const skuCodeParam = searchParams.get('skuCode') || '';
      if (skuIds.length > 0) {
        const idSet = new Set(skuIds);
        api.get('/catalog/skus', {
          params: {
            ids: skuIds.join(','),
            q: skuCodeParam || undefined,
            limit: 200
          }
        })
          .then((r) => {
            const loadedSkus = (r.data?.skus || []).filter((sk) => idSet.has(sk._id));
            if (loadedSkus.length > 0) {
              setQueueItems((prev) => {
                const map = new Map(prev.map((p) => [p._id, { ...p }]));
                for (const sk of loadedSkus) {
                  if (!map.has(sk._id)) map.set(sk._id, { ...sk, quantity: 1 });
                }
                return Array.from(map.values());
              });
            }
          })
          .catch(() => {});
      }
    }
  }, [searchParams]);

  useEffect(() => {
    loadStatement();
  }, [stmtCategory, stmtMonth, stmtYear, stmtDate]);

  useEffect(() => {
    api.get('/catalog/skus', {
      params: { brand: selectedBrand || undefined, q: styleSearch || undefined, limit: 40 }
    }).then((r) => setAvailableSkus(r.data.skus || [])).catch(() => {});
  }, [selectedBrand, styleSearch]);

  const addSkuToQueue = (sku) => {
    setQueueItems((prev) => {
      const idx = prev.findIndex((i) => i._id === sku._id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx].quantity += 1;
        return copy;
      }
      return [...prev, { ...sku, quantity: 1 }];
    });
  };

  const handleExcelUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await api.post('/labels/bulk-excel-validate', fd);
      const matched = res.data.matched || [];
      const unmatched = res.data.unmatched || [];
      if (matched.length > 0) {
        setQueueItems((prev) => {
          const map = new Map(prev.map((p) => [p._id, { ...p }]));
          for (const m of matched) {
            if (map.has(m._id)) {
              const existing = map.get(m._id);
              map.set(m._id, {
                ...existing,
                quantity: (Number(existing.quantity) || 0) + (Number(m.quantity) || 1)
              });
            } else {
              map.set(m._id, { ...m, quantity: Number(m.quantity) || 1 });
            }
          }
          return Array.from(map.values());
        });
      } else if (unmatched.length === 0) {
        alert('No SKU rows found in the uploaded Excel file.');
      }
      setUnmatchedExcel(unmatched);
    } catch (err) {
      alert(err.response?.data?.error || 'Excel validation failed');
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmPrint = () => {
    if (queueItems.length === 0) return;
    const firstSku = queueItems[0];
    sessionStorage.setItem(
      'labelStudioBulkQueue',
      JSON.stringify(
        queueItems.map((q) => ({
          skuRef: q._id,
          skuCode: q.skuCode,
          sellerSkuCode: q.sellerSkuCode || '',
          van: q.van || '',
          styleCode: q.styleCode || '',
          colour: q.colour || '',
          size: q.size || '',
          quantity: Math.max(1, Number(q.quantity) || 1),
        }))
      )
    );
    const params = new URLSearchParams();
    if (firstSku?.skuCode) params.set('sku', firstSku.skuCode);
    if (templateId) params.set('templateId', templateId);
    params.set('labelCode', categoryCode);
    params.set('qty', String(totalLabels || 1));
    params.set('bulk', '1');
    params.set('print', '1');
    navigate(`/label-studio?${params.toString()}`);
  };

  const handleDownloadStatement = async () => {
    try {
      const res = await api.get('/labels/statements/download', {
        params: {
          category: stmtCategory,
          month: stmtMonth,
          year: stmtYear,
          date: stmtDate || undefined
        },
        responseType: 'blob'
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.download = `Statement_${stmtCategory}_${stmtYear}-${String(stmtMonth).padStart(2, '0')}${stmtDate ? '_' + stmtDate : ''}.xlsx`;
      link.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to download statement');
    }
  };

  const totalLabels = queueItems.reduce((acc, it) => acc + (Number(it.quantity) || 1), 0);

  return (
    <div>
      <div className="editorial-header">
        <div>
          <div className="editorial-kicker">High-Volume Production</div>
          <h1 className="editorial-title">Bulk Label Printing</h1>
          <p className="editorial-subtitle">
            Select SKUs by brand/style or upload an Excel batch sheet validated against MongoDB.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          <a href={resolveAssetUrl(`/api/labels/bulk-excel-template?token=${localStorage.getItem('threadstock_token')}`)} className="btn btn-outline btn-sm">
            <Download size={14} /> Excel Template
          </a>
          <label className="btn btn-outline btn-sm" style={{ cursor: 'pointer' }}>
            <UploadCloud size={14} /> Upload Bulk Excel
            <input type="file" accept=".xlsx,.xls,.csv" hidden onChange={handleExcelUpload} />
          </label>
        </div>
      </div>

      {unmatchedExcel.length > 0 && (
        <div className="card card-pad" style={{ marginBottom: 18, borderColor: 'var(--status-warning)', background: 'rgba(180, 83, 9, 0.06)' }}>
          <div style={{ fontWeight: 700, color: 'var(--status-warning)', fontSize: 13, marginBottom: 6 }}>
            {unmatchedExcel.length} Unmatched SKU(s) in Uploaded Excel (Excluded from Print Queue)
          </div>
          <div className="mono" style={{ fontSize: 12 }}>
            {unmatchedExcel.map((u) => `${u.skuCode} (Qty: ${u.quantity})`).join(', ')}
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, marginBottom: 24 }}>
        {/* Left: SKU Picker */}
        <div className="card card-pad">
          <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>1. Select SKUs</h3>
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <select className="select" value={selectedBrand} onChange={(e) => setSelectedBrand(e.target.value)}>
              <option value="">All Brands</option>
              {brands.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
            <input
              className="input"
              style={{ flex: 1 }}
              placeholder="Filter by style, SKU, colour..."
              value={styleSearch}
              onChange={(e) => setStyleSearch(e.target.value)}
            />
          </div>
          <div style={{ maxHeight: 340, overflowY: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>SKU Code</th>
                  <th>Style / Colour / Size</th>
                  <th>MRP</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {availableSkus.map((sk) => (
                  <tr key={sk._id}>
                    <td className="mono" style={{ fontSize: 12 }}>{sk.skuCode}</td>
                    <td style={{ fontSize: 12 }}>{sk.styleCode} • {sk.colour} • {sk.size}</td>
                    <td className="mono">₹{sk.mrp || 0}</td>
                    <td>
                      <button className="btn btn-sm btn-outline" onClick={() => addSkuToQueue(sk)}>Add</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right: Print Queue & Confirm */}
        <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <h3 style={{ fontSize: 15, fontWeight: 700 }}>2. Print Batch ({queueItems.length} SKUs • {totalLabels} Labels)</h3>
              {queueItems.length > 0 && (
                <button className="btn btn-sm btn-outline" onClick={() => setQueueItems([])}>Clear</button>
              )}
            </div>

            <div style={{ maxHeight: 240, overflowY: 'auto', marginBottom: 14 }}>
              {queueItems.length === 0 ? (
                <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                  Add SKUs from the left or upload an Excel sheet to build your print batch.
                </div>
              ) : (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>SKU</th>
                      <th>Details</th>
                      <th>Qty</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {queueItems.map((it, idx) => (
                      <tr key={`${it._id}-${idx}`}>
                        <td className="mono" style={{ fontSize: 12 }}>{it.skuCode}</td>
                        <td style={{ fontSize: 12 }}>{it.brand} • {it.colour} • {it.size}</td>
                        <td>
                          <input
                            type="number"
                            min={1}
                            max={500}
                            className="input"
                            style={{ width: 64, padding: '4px 6px' }}
                            value={it.quantity}
                            onChange={(e) => {
                              const copy = [...queueItems];
                              copy[idx].quantity = Math.max(1, Number(e.target.value));
                              setQueueItems(copy);
                            }}
                          />
                        </td>
                        <td>
                          <button
                            className="btn btn-sm btn-outline"
                            onClick={() => setQueueItems((p) => p.filter((_, i) => i !== idx))}
                          >
                            ×
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 110px', gap: 10 }}>
              <select className="select" value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
                {templates.map((t) => <option key={t._id} value={t._id}>{t.templateName}</option>)}
              </select>
              <select className="select" value={printerId} onChange={(e) => setPrinterId(e.target.value)}>
                {printers.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
              </select>
              <select className="select" value={categoryCode} onChange={(e) => setCategoryCode(e.target.value)} title="Store / Category">
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <button
              className="btn btn-blue"
              disabled={queueItems.length === 0 || printing}
              onClick={handleConfirmPrint}
            >
              <Printer size={15} /> {printing ? 'Generating Print Batch...' : `Confirm & Generate ${totalLabels} Labels (PDF + TSPL)`}
            </button>
          </div>
        </div>
      </div>

      {/* Statement & Print History Section */}
      <div className="card card-pad">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className={`btn btn-sm ${bottomTab === 'statement' ? 'btn-blue' : 'btn-outline'}`}
              onClick={() => setBottomTab('statement')}
            >
              <FileSpreadsheet size={14} /> Statement (RK, SL, NS, JM, GR, OL)
            </button>
            <button
              type="button"
              className={`btn btn-sm ${bottomTab === 'history' ? 'btn-blue' : 'btn-outline'}`}
              onClick={() => setBottomTab('history')}
            >
              Print Queue &amp; Job History
            </button>
          </div>
          {bottomTab === 'statement' && statement && (
            <span
              className={`badge ${statement.periodStatus === 'ACTIVE' ? 'badge-success' : 'badge-neutral'}`}
              style={{ fontSize: 11.5 }}
            >
              {statement.yearMonth} • {statement.periodStatus === 'ACTIVE' ? 'ACTIVE MONTH (Auto-resets on 1st)' : statement.periodStatus}
            </span>
          )}
        </div>

        {bottomTab === 'statement' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* Filters & Download */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <select className="select" value={stmtCategory} onChange={(e) => setStmtCategory(e.target.value)}>
                  <option value="ALL">All Categories</option>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <select className="select" value={stmtMonth} onChange={(e) => setStmtMonth(Number(e.target.value))}>
                  {MONTHS.map((m, idx) => (
                    <option key={m} value={idx + 1}>{m}</option>
                  ))}
                </select>
                <select className="select" value={stmtYear} onChange={(e) => setStmtYear(Number(e.target.value))}>
                  {[2024, 2025, 2026, 2027, 2028, 2029, 2030].map((y) => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
                <input
                  type="date"
                  className="input"
                  value={stmtDate}
                  onChange={(e) => setStmtDate(e.target.value)}
                  title="Filter by specific date"
                />
                {stmtDate && (
                  <button type="button" className="btn btn-sm btn-outline" onClick={() => setStmtDate('')}>
                    Clear Date
                  </button>
                )}
              </div>

              <button type="button" className="btn btn-primary btn-sm" onClick={handleDownloadStatement}>
                <Download size={14} /> Download Statement (.xlsx)
              </button>
            </div>

            {/* Category Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10 }}>
              {(statement?.summaryByCategory || CATEGORIES.map((c) => ({ category: c, totalLabels: 0, jobCount: 0 }))).map((s) => (
                <div
                  key={s.category}
                  onClick={() => setStmtCategory(stmtCategory === s.category ? 'ALL' : s.category)}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: `1px solid ${stmtCategory === s.category ? '#2563EB' : 'var(--border-subtle)'}`,
                    background: stmtCategory === s.category ? '#EFF6FF' : '#FAF9F6',
                    cursor: 'pointer'
                  }}
                >
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#2563EB' }}>{s.category}</div>
                  <div style={{ fontSize: 20, fontWeight: 700, marginTop: 2 }}>{s.totalLabels}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{s.jobCount} job(s)</div>
                </div>
              ))}
            </div>

            {/* Date-Wise & SKU Statement Table */}
            {loadingStmt ? (
              <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>Loading statement...</div>
            ) : !statement || statement.entries?.length === 0 ? (
              <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
                No printed labels recorded for {stmtCategory} in {MONTHS[stmtMonth - 1]} {stmtYear}{stmtDate ? ` (${stmtDate})` : ''}.
              </div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Category</th>
                      <th>Job Number</th>
                      <th>Lot Number</th>
                      <th>Brand</th>
                      <th>SKU Code</th>
                      <th>Seller SKU</th>
                      <th>Qty</th>
                    </tr>
                  </thead>
                  <tbody>
                    {statement.entries.map((row, idx) => (
                      <tr key={`${row.jobNumber}-${row.skuCode}-${idx}`}>
                        <td className="mono">{row.date}</td>
                        <td><span className="badge badge-blue">{row.category}</span></td>
                        <td className="mono" style={{ fontSize: 12 }}>{row.jobNumber}</td>
                        <td className="mono" style={{ fontSize: 12 }}>{row.lotNumber || '—'}</td>
                        <td style={{ fontWeight: 600 }}>{row.brand}</td>
                        <td className="mono">{row.skuCode}</td>
                        <td className="mono" style={{ fontSize: 12 }}>{row.sellerSkuCode}</td>
                        <td><strong>{row.quantity}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Job Number</th>
                  <th>Category</th>
                  <th>Status</th>
                  <th>SKUs / Labels</th>
                  <th>Template</th>
                  <th>Printer</th>
                  <th>By</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {printJobs.map((pj) => (
                  <tr key={pj._id}>
                    <td className="mono" style={{ fontWeight: 600 }}>{pj.jobNumber}</td>
                    <td><span className="badge badge-blue">{pj.categoryCode || 'RK'}</span></td>
                    <td>
                      <span className={`badge ${pj.status === 'completed' ? 'badge-success' : pj.status === 'cancelled' ? 'badge-danger' : 'badge-warning'}`}>
                        {pj.status === 'completed' ? <CheckCircle2 size={11} /> : <XCircle size={11} />} {pj.status}
                      </span>
                    </td>
                    <td>{pj.totalSkus} SKUs / <strong>{pj.totalLabels}</strong> labels</td>
                    <td style={{ fontSize: 12 }}>{pj.templateName}</td>
                    <td style={{ fontSize: 12 }}>{pj.printerName}</td>
                    <td>{pj.createdBy}</td>
                    <td>
                      <div style={{ display: 'flex', gap: 6 }}>
                        {pj.pdfUrl && (
                          <a href={resolveAssetUrl(pj.pdfUrl)} target="_blank" rel="noreferrer" className="btn btn-sm btn-outline">PDF</a>
                        )}
                        <button
                          className="btn btn-sm btn-outline"
                          onClick={async () => {
                            await api.post(`/labels/print-jobs/${pj._id}/reprint`);
                            loadJobs();
                          }}
                          title="Reprint"
                        >
                          <RefreshCw size={12} />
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
    </div>
  );
}
