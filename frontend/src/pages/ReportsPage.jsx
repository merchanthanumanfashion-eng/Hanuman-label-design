import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  Database,
  Layers,
  Barcode,
  Tag,
  Building2,
  Printer,
  RefreshCw,
  AlertCircle,
  Filter,
} from 'lucide-react';
import api, { resolveAssetUrl } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import ColourSwatch from '../components/ColourSwatch';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'colour', label: 'Colour Analysis' },
  { id: 'size', label: 'Size Analysis' },
  { id: 'brand', label: 'Brand Analysis' },
  { id: 'category', label: 'Category Analysis' },
  { id: 'production', label: 'Production Reports' },
];

const CHART_PALETTE = [
  '#2563EB',
  '#0F766E',
  '#4F46E5',
  '#D97706',
  '#0369A1',
  '#BE123C',
  '#059669',
  '#7C3AED',
  '#475569',
];

const BRAND_TO_COMPANY = {
  CAZZBA: 'Hanuman Fashion',
  RESLAG: 'Hanuman Fashion',
  ROADSTER: 'Hanuman Fashion',
  SZTORI: 'Hanuman Fashion',
  'MAST & HARBOUR': 'Hanuman Fashion',
  'MAST&HARBOUR': 'Hanuman Fashion',
  INVICTUS: 'Hanuman Fashion',
  'CARBONN CLOTH': 'CR Creation',
  'CARBON CLOTH': 'CR Creation',
  'HERE&NOW': 'Maruthi Fashion',
  'HERE & NOW': 'Maruthi Fashion',
  'ROUGH & READY': 'Maruthi Fashion',
  'ROUGH&READY': 'Maruthi Fashion',
  'MARUTHI FASHION': 'Maruthi Fashion',
  'MODA RAPIDO': 'Star Fashion',
};

function getCompanyForBrand(brandName) {
  const key = String(brandName || '').trim().toUpperCase();
  return BRAND_TO_COMPANY[key] || 'Hanuman Fashion';
}

function InteractiveLineChart({ data }) {
  const [hoverIdx, setHoverIdx] = useState(null);

  if (!data || data.length === 0) {
    return (
      <div style={{ padding: 36, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
        No brand/style trend data available for the selected filters.
      </div>
    );
  }

  const width = 680;
  const height = 240;
  const pad = { top: 20, right: 24, bottom: 48, left: 48 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxStyles = Math.max(1, ...data.map((d) => d.styles || 0));
  const maxSkus = Math.max(1, ...data.map((d) => d.skus || 0));

  const xFor = (i) =>
    data.length === 1 ? pad.left + plotW / 2 : pad.left + (i / (data.length - 1)) * plotW;
  const yStyle = (v) => pad.top + plotH - (v / maxStyles) * plotH;
  const ySku = (v) => pad.top + plotH - (v / maxSkus) * plotH;

  const stylePath = data
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yStyle(d.styles || 0).toFixed(1)}`)
    .join(' ');
  const skuPath = data
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${ySku(d.skus || 0).toFixed(1)}`)
    .join(' ');

  const activePoint = hoverIdx !== null ? data[hoverIdx] : null;

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', gap: 16, fontSize: 12 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#1F2937', fontWeight: 600 }}>
            <span style={{ width: 12, height: 3, background: '#2563EB', borderRadius: 2 }} /> SKUs (Right/Scaled)
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#1F2937', fontWeight: 600 }}>
            <span style={{ width: 12, height: 3, background: '#0F766E', borderRadius: 2 }} /> Styles
          </span>
        </div>
        {activePoint && (
          <div className="mono" style={{ fontSize: 12, color: '#1E40AF', background: '#EFF6FF', padding: '4px 10px', borderRadius: 6, border: '1px solid #BFDBFE' }}>
            <strong>{activePoint.label}</strong>: {activePoint.styles} Styles • {activePoint.skus} SKUs
          </div>
        )}
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const y = pad.top + plotH * (1 - t);
          return (
            <g key={t}>
              <line x1={pad.left} y1={y} x2={width - pad.right} y2={y} stroke="#E5E7EB" strokeDasharray="3 3" />
              <text x={pad.left - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#6B7280">
                {Math.round(maxSkus * t)}
              </text>
            </g>
          );
        })}

        <path d={skuPath} fill="none" stroke="#2563EB" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        <path d={stylePath} fill="none" stroke="#0F766E" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />

        {data.map((d, i) => {
          const cx = xFor(i);
          const cySku = ySku(d.skus || 0);
          const cyStyle = yStyle(d.styles || 0);
          const isHover = hoverIdx === i;
          return (
            <g
              key={d.label}
              style={{ cursor: 'pointer' }}
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
            >
              {isHover && (
                <line x1={cx} y1={pad.top} x2={cx} y2={pad.top + plotH} stroke="#93C5FD" strokeWidth="1.5" />
              )}
              <circle cx={cx} cy={cySku} r={isHover ? 6 : 4} fill="#2563EB" stroke="#FFFFFF" strokeWidth="1.5" />
              <circle cx={cx} cy={cyStyle} r={isHover ? 6 : 4} fill="#0F766E" stroke="#FFFFFF" strokeWidth="1.5" />
              <text
                x={cx}
                y={height - 14}
                textAnchor="middle"
                fontSize="10"
                fill={isHover ? '#111827' : '#6B7280'}
                fontWeight={isHover ? '700' : '500'}
              >
                {d.shortLabel}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function InteractiveDonutChart({ title, items, emptyMessage = 'No data available.' }) {
  const [hoverIdx, setHoverIdx] = useState(null);
  const total = items.reduce((sum, it) => sum + (it.value || 0), 0);

  if (!items.length || total === 0) {
    return (
      <div className="card card-pad">
        <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>{title}</h3>
        <div style={{ padding: 36, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>{emptyMessage}</div>
      </div>
    );
  }

  const size = 180;
  const cx = size / 2;
  const cy = size / 2;
  const r = 64;
  const circumference = 2 * Math.PI * r;

  let cumulative = 0;
  const slices = items.map((it, idx) => {
    const fraction = (it.value || 0) / total;
    const dash = fraction * circumference;
    const offset = -cumulative * circumference;
    cumulative += fraction;
    return {
      ...it,
      color: CHART_PALETTE[idx % CHART_PALETTE.length],
      dash,
      offset,
      pct: (fraction * 100).toFixed(1),
    };
  });

  const activeSlice = hoverIdx !== null ? slices[hoverIdx] : null;

  return (
    <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>{title}</h3>
        <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          {total.toLocaleString()} SKUs
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap', justifyContent: 'center' }}>
        <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
          <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
            <circle cx={cx} cy={cy} r={r} fill="none" stroke="#F3F4F6" strokeWidth="24" />
            {slices.map((s, idx) => (
              <circle
                key={s.label}
                cx={cx}
                cy={cy}
                r={r}
                fill="none"
                stroke={s.color}
                strokeWidth={hoverIdx === idx ? 28 : 24}
                strokeDasharray={`${s.dash} ${circumference}`}
                strokeDashoffset={s.offset}
                transform={`rotate(-90 ${cx} ${cy})`}
                style={{ cursor: 'pointer', transition: 'stroke-width 0.15s ease' }}
                onMouseEnter={() => setHoverIdx(idx)}
                onMouseLeave={() => setHoverIdx(null)}
              />
            ))}
          </svg>
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              pointerEvents: 'none',
              textAlign: 'center',
              padding: 12,
            }}
          >
            <div style={{ fontSize: 18, fontWeight: 700, color: '#111827', lineHeight: 1.1 }}>
              {activeSlice ? activeSlice.value.toLocaleString() : total.toLocaleString()}
            </div>
            <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 2, maxWidth: 84, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {activeSlice ? `${activeSlice.label} (${activeSlice.pct}%)` : 'Total SKUs'}
            </div>
          </div>
        </div>

        <div style={{ flex: 1, minWidth: 160, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {slices.slice(0, 7).map((s, idx) => (
            <div
              key={s.label}
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: 12.5,
                padding: '4px 6px',
                borderRadius: 6,
                background: hoverIdx === idx ? '#EFF6FF' : 'transparent',
                cursor: 'pointer',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 600 }}>
                <span style={{ width: 9, height: 9, borderRadius: '50%', background: s.color, flexShrink: 0 }} />
                <span>{s.label}</span>
              </span>
              <span className="mono" style={{ color: 'var(--text-secondary)', fontSize: 12 }}>
                {s.value.toLocaleString()} ({s.pct}%)
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ProgressDistributionTable({ title, rows, renderLabel, emptyMessage }) {
  const maxVal = Math.max(1, ...rows.map((r) => r.count || 0));
  const totalVal = Math.max(1, rows.reduce((s, r) => s + (r.count || 0), 0));

  return (
    <div className="card card-pad">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <h3 style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>{title}</h3>
        <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          {rows.length} entries
        </span>
      </div>
      {rows.length === 0 ? (
        <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>{emptyMessage}</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {rows.map((row, idx) => {
            const pctOfMax = Math.round(((row.count || 0) / maxVal) * 100);
            const pctShare = (((row.count || 0) / totalVal) * 100).toFixed(1);
            return (
              <div key={row._id || idx} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5 }}>
                  <div>{renderLabel(row)}</div>
                  <div className="mono" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    <strong>{(row.count || 0).toLocaleString()}</strong> SKUs ({pctShare}%)
                  </div>
                </div>
                <div style={{ width: '100%', height: 7, background: '#EFECE5', borderRadius: 999, overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${pctOfMax}%`,
                      height: '100%',
                      background: '#2563EB',
                      borderRadius: 999,
                      transition: 'width 0.25s ease',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function ReportsPage() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('overview');
  const [brandFilter, setBrandFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');

  const fetchOverview = () => {
    setLoading(true);
    setError('');
    api
      .get('/reports/overview', {
        params: {
          brand: brandFilter || undefined,
          category: categoryFilter || undefined,
        },
      })
      .then((res) => setData(res.data))
      .catch((err) => {
        console.error(err);
        setError(err.response?.data?.error || 'Unable to load MongoDB analytics.');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchOverview();
  }, [brandFilter, categoryFilter]);

  const companyBreakdown = useMemo(() => {
    if (!data?.brandBreakdown) return [];
    const map = new Map();
    for (const b of data.brandBreakdown) {
      const company = getCompanyForBrand(b._id);
      if (!map.has(company)) {
        map.set(company, { label: company, value: 0, styles: 0 });
      }
      const entry = map.get(company);
      entry.value += b.skus || 0;
      entry.styles += b.styles || 0;
    }
    return Array.from(map.values()).sort((a, b) => b.value - a.value);
  }, [data]);

  const categoryChartData = useMemo(() => {
    if (!data?.categoryBreakdown) return [];
    return data.categoryBreakdown.map((c) => ({
      label: c._id || 'Other',
      value: c.skus || 0,
      styles: c.styles || 0,
    }));
  }, [data]);

  const trendData = useMemo(() => {
    if (!data?.brandBreakdown) return [];
    return data.brandBreakdown.slice(0, 10).map((b) => {
      const label = b._id || 'Unassigned';
      return {
        label,
        shortLabel: label.length > 9 ? `${label.slice(0, 8)}…` : label,
        styles: b.styles || 0,
        skus: b.skus || 0,
      };
    });
  }, [data]);

  const token = localStorage.getItem('threadstock_token');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Header & Exports */}
      <div className="editorial-header" style={{ marginBottom: 0 }}>
        <div>
          <div className="editorial-kicker">MongoDB Live Aggregations</div>
          <h1 className="editorial-title">Reports &amp; Analytics</h1>
          <p className="editorial-subtitle">
            Real-time brand, company, category, colour, size, and production label printing intelligence.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <a href={resolveAssetUrl(`/api/reports/export/excel?token=${token}`)} className="btn btn-outline">
            <Download size={15} /> Export Excel
          </a>
          <a href={resolveAssetUrl(`/api/reports/export/pdf?token=${token}`)} className="btn btn-primary">
            <Download size={15} /> Export PDF
          </a>
          {user?.role === 'admin' && (
            <a href={resolveAssetUrl(`/api/reports/backup?token=${token}`)} className="btn btn-outline">
              <Database size={15} /> JSON Backup
            </a>
          )}
        </div>
      </div>

      {/* Filters & Tabs */}
      <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`btn btn-sm ${activeTab === tab.id ? 'btn-blue' : 'btn-outline'}`}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Filter size={14} color="var(--text-muted)" />
            <select className="select" value={brandFilter} onChange={(e) => setBrandFilter(e.target.value)}>
              <option value="">All Brands</option>
              {(data?.filters?.brands || []).map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
            <select className="select" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
              <option value="">All Categories</option>
              {(data?.filters?.categories || []).map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            {(brandFilter || categoryFilter) && (
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => {
                  setBrandFilter('');
                  setCategoryFilter('');
                }}
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="card card-pad" style={{ borderLeft: '4px solid #DC2626', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: '#991B1B', fontSize: 13.5 }}>
            <AlertCircle size={16} /> {error}
          </span>
          <button type="button" className="btn btn-sm btn-outline" onClick={fetchOverview}>
            <RefreshCw size={13} /> Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="card card-pad" style={{ padding: 48, textAlign: 'center', color: 'var(--text-muted)' }}>
          Calculating MongoDB analytics...
        </div>
      ) : !data ? (
        <div className="card card-pad" style={{ padding: 48, textAlign: 'center', color: 'var(--text-muted)' }}>
          No analytics data available.
        </div>
      ) : (
        <>
          {/* KPI Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 14 }}>
            <div className="card card-pad">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Total Styles</span>
                <Layers size={16} color="#2563EB" />
              </div>
              <div style={{ fontSize: 28, fontWeight: 700, marginTop: 6 }}>{(data.kpis?.totalStyles || 0).toLocaleString()}</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                {data.kpis?.stylesWithImages || 0} with images
              </div>
            </div>

            <div className="card card-pad">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Total SKUs</span>
                <Barcode size={16} color="#2563EB" />
              </div>
              <div style={{ fontSize: 28, fontWeight: 700, marginTop: 6 }}>{(data.kpis?.totalSkus || 0).toLocaleString()}</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                Active barcoded SKUs
              </div>
            </div>

            <div className="card card-pad">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Total Brands</span>
                <Tag size={16} color="#2563EB" />
              </div>
              <div style={{ fontSize: 28, fontWeight: 700, marginTop: 6 }}>{(data.kpis?.totalBrands || 0).toLocaleString()}</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                {data.kpis?.totalTemplates || 0} label templates
              </div>
            </div>

            <div className="card card-pad">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Total Companies</span>
                <Building2 size={16} color="#2563EB" />
              </div>
              <div style={{ fontSize: 28, fontWeight: 700, marginTop: 6 }}>{companyBreakdown.length}</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                {data.kpis?.totalPrintJobs || 0} print jobs logged
              </div>
            </div>
          </div>

          {activeTab === 'overview' && (
            <>
              {/* Style vs SKU Trend */}
              <div className="card card-pad">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <h3 style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>Style vs SKU Trend</h3>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Hover points to inspect brand counts</span>
                </div>
                <InteractiveLineChart data={trendData} />
              </div>

              {/* Donut Charts */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 18 }}>
                <InteractiveDonutChart
                  title="SKUs by Company"
                  items={companyBreakdown}
                  emptyMessage="No company SKU data found."
                />
                <InteractiveDonutChart
                  title="SKUs by Category"
                  items={categoryChartData}
                  emptyMessage="No category SKU data found."
                />
              </div>

              {/* Distribution Tables with Progress Bars */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 18 }}>
                <ProgressDistributionTable
                  title="Top Colours Distribution"
                  rows={data.colourDistribution || []}
                  emptyMessage="No colour records found."
                  renderLabel={(c) => <ColourSwatch colour={c._id || 'UNSPECIFIED'} size={11} />}
                />
                <ProgressDistributionTable
                  title="Size-Wise Distribution"
                  rows={data.sizeDistribution || []}
                  emptyMessage="No size records found."
                  renderLabel={(s) => <span className="badge badge-neutral">{s._id || 'FREE'}</span>}
                />
              </div>
            </>
          )}

          {activeTab === 'colour' && (
            <ProgressDistributionTable
              title="Top Colours Distribution"
              rows={data.colourDistribution || []}
              emptyMessage="No colour records found."
              renderLabel={(c) => <ColourSwatch colour={c._id || 'UNSPECIFIED'} size={12} />}
            />
          )}

          {activeTab === 'size' && (
            <ProgressDistributionTable
              title="Size-Wise Distribution"
              rows={data.sizeDistribution || []}
              emptyMessage="No size records found."
              renderLabel={(s) => <span className="badge badge-neutral">{s._id || 'FREE'}</span>}
            />
          )}

          {activeTab === 'brand' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div className="card card-pad">
                <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>Style vs SKU Trend</h3>
                <InteractiveLineChart data={trendData} />
              </div>
              <div className="card card-pad">
                <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>Brand-Wise Breakdown</h3>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Brand</th>
                        <th>Company</th>
                        <th>Styles</th>
                        <th>SKUs</th>
                        <th>Templates</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(data.brandBreakdown || []).map((b) => (
                        <tr key={b._id}>
                          <td style={{ fontWeight: 700 }}>{b._id || 'Unassigned'}</td>
                          <td>{getCompanyForBrand(b._id)}</td>
                          <td className="mono">{b.styles || 0}</td>
                          <td className="mono">{b.skus || 0}</td>
                          <td className="mono">{b.templates || 0}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'category' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 18 }}>
              <InteractiveDonutChart
                title="SKUs by Category"
                items={categoryChartData}
                emptyMessage="No category SKU data found."
              />
              <div className="card card-pad">
                <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>Category Breakdown</h3>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Category</th>
                        <th>Styles</th>
                        <th>SKUs</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(data.categoryBreakdown || []).map((c) => (
                        <tr key={c._id}>
                          <td style={{ fontWeight: 600 }}>{c._id || 'Other'}</td>
                          <td className="mono">{c.styles || 0}</td>
                          <td className="mono">{c.skus || 0}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'production' && (
            <div className="card card-pad">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                <Printer size={16} color="#2563EB" />
                <h3 style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>Brand-Wise Printing Activity</h3>
              </div>
              {data.printingByBrand?.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No printing activity recorded yet.</div>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Brand</th>
                        <th>Print Jobs</th>
                        <th>Total Labels Printed</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.printingByBrand.map((p) => (
                        <tr key={p._id}>
                          <td style={{ fontWeight: 600 }}>{p._id || 'Unassigned'}</td>
                          <td>{p.jobs}</td>
                          <td className="mono">{p.labelsPrinted}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
