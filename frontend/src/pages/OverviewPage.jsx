import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  AlertTriangle,
  CheckCircle2,
  Printer,
  UploadCloud,
  Barcode,
  Tag,
  Camera,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Layers,
  Search,
  RefreshCw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import api, { resolveAssetUrl } from '../services/api';

const HERO_BG_URL =
  'https://res.cloudinary.com/dordxhzd/image/upload/v1796715467/brand_universe/hanuman_fashion.jpg';

const DONUT_COLORS = [
  '#1D4ED8',
  '#0F766E',
  '#6D28D9',
  '#D97706',
  '#0284C7',
  '#BE123C',
  '#059669',
];

const CATEGORY_VISUALS = {
  Shirts: {
    gradient: 'linear-gradient(135deg, #0F172A 0%, #1E3A8A 100%)',
    accent: '#D4AF37',
    tag: 'Formal & Casual',
  },
  Trousers: {
    gradient: 'linear-gradient(135deg, #1E293B 0%, #0F766E 100%)',
    accent: '#99F6E4',
    tag: 'Tailored & Chinos',
  },
  'Cargo Trousers': {
    gradient: 'linear-gradient(135deg, #1F2937 0%, #7C2D12 100%)',
    accent: '#FDE68A',
    tag: 'Utility & Multi-Pocket',
  },
  Joggers: {
    gradient: 'linear-gradient(135deg, #312E81 0%, #4C1D95 100%)',
    accent: '#DDD6FE',
    tag: 'Athleisure & Knit',
  },
  Shorts: {
    gradient: 'linear-gradient(135deg, #0C4A6E 0%, #0369A1 100%)',
    accent: '#BAE6FD',
    tag: 'Summer & Cargo',
  },
};

function DashboardSkeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div
        className="card"
        style={{
          height: 160,
          background: 'linear-gradient(120deg, #0F172A, #1E293B)',
          opacity: 0.9,
        }}
      />
      <div className="grid-kpi">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="card card-pad" style={{ height: 120, background: '#F8F6F1' }} />
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 20 }}>
        <div className="card card-pad" style={{ height: 300, background: '#F8F6F1' }} />
        <div className="card card-pad" style={{ height: 300, background: '#F8F6F1' }} />
      </div>
    </div>
  );
}

export default function OverviewPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [brandQuery, setBrandQuery] = useState('');
  const navigate = useNavigate();

  const loadDashboard = () => {
    setLoading(true);
    setError('');
    api
      .get('/reports/overview')
      .then((res) => setData(res.data))
      .catch((err) => {
        console.error(err);
        setError(err.response?.data?.error || 'Unable to load Command Centre analytics.');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  const trendData = useMemo(() => {
    if (!data?.brandBreakdown) return [];
    return data.brandBreakdown.slice(0, 8).map((b) => ({
      name: b._id || 'Unassigned',
      shortName: (b._id || 'N/A').length > 10 ? `${(b._id || '').slice(0, 9)}…` : b._id || 'N/A',
      styles: b.styles || 0,
      skus: b.skus || 0,
      templates: b.templates || 0,
    }));
  }, [data]);

  const donutData = useMemo(() => {
    if (!data?.categoryBreakdown) return [];
    return data.categoryBreakdown.map((c) => ({
      name: c._id || 'Other',
      value: c.skus || 0,
      styles: c.styles || 0,
    }));
  }, [data]);

  const filteredBrands = useMemo(() => {
    if (!data?.brandBreakdown) return [];
    const q = brandQuery.trim().toLowerCase();
    if (!q) return data.brandBreakdown;
    return data.brandBreakdown.filter((b) => String(b._id || '').toLowerCase().includes(q));
  }, [data, brandQuery]);

  const featuredCategories = useMemo(() => {
    const order = ['Shirts', 'Trousers', 'Cargo Trousers', 'Joggers', 'Shorts'];
    const map = new Map((data?.categoryBreakdown || []).map((c) => [c._id, c]));
    return order.map((name) => ({
      name,
      styles: map.get(name)?.styles || 0,
      skus: map.get(name)?.skus || 0,
    }));
  }, [data]);

  if (loading) return <DashboardSkeleton />;

  if (error || !data) {
    return (
      <div className="card card-pad" style={{ padding: 40, textAlign: 'center' }}>
        <div style={{ fontSize: 16, fontWeight: 700, color: '#991B1B', marginBottom: 8 }}>
          {error || 'Unable to load Command Centre overview.'}
        </div>
        <button className="btn btn-primary" onClick={loadDashboard}>
          <RefreshCw size={15} /> Retry
        </button>
      </div>
    );
  }

  const { kpis, recentImports, recentPrints } = data;
  const photoCoveragePct = kpis.totalStyles
    ? Math.round((kpis.stylesWithImages / kpis.totalStyles) * 100)
    : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      {/* Hero Banner */}
      <div
        style={{
          position: 'relative',
          borderRadius: 16,
          overflow: 'hidden',
          padding: '28px 30px',
          background: '#0F172A',
          color: '#FFFFFF',
          boxShadow: '0 14px 36px rgba(15, 23, 42, 0.16)',
          border: '1px solid rgba(212, 175, 55, 0.28)',
        }}
      >
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundImage: `url(${HERO_BG_URL})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center right',
            opacity: 0.22,
          }}
        />
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background:
              'linear-gradient(105deg, rgba(15, 23, 42, 0.96) 0%, rgba(15, 23, 42, 0.86) 58%, rgba(30, 58, 138, 0.72) 100%)',
          }}
        />

        <div
          style={{
            position: 'relative',
            zIndex: 2,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 18,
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
                background: 'rgba(212, 175, 55, 0.14)',
                border: '1px solid rgba(212, 175, 55, 0.35)',
                padding: '4px 10px',
                borderRadius: 999,
                marginBottom: 10,
              }}
            >
              <Sparkles size={12} /> Live Fashion Intelligence • {kpis.totalBrands} Brands • {kpis.totalStyles} Styles
            </div>
            <h1
              style={{
                fontFamily: 'var(--font-editorial)',
                fontSize: 32,
                fontWeight: 700,
                margin: 0,
                lineHeight: 1.15,
                color: '#FFFFFF',
              }}
            >
              Hanuman Fashion Command Centre
            </h1>
            <p style={{ margin: '8px 0 0', fontSize: 13.5, color: '#CBD5E1', letterSpacing: '0.04em' }}>
              Production &bull; Inventory &bull; Orders &bull; Labels &bull; Analytics
            </p>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              className="btn"
              style={{
                background: 'rgba(255,255,255,0.1)',
                color: '#FFFFFF',
                border: '1px solid rgba(255,255,255,0.22)',
              }}
              onClick={() => navigate('/import-centre')}
            >
              <UploadCloud size={15} /> Import Centre
            </button>
            <button
              className="btn"
              style={{
                background: 'linear-gradient(135deg, #2563EB, #1D4ED8)',
                color: '#FFFFFF',
                border: 'none',
                boxShadow: '0 6px 18px rgba(37, 99, 235, 0.35)',
              }}
              onClick={() => navigate('/catalogue')}
            >
              Explore Catalogue <ArrowUpRight size={15} />
            </button>
          </div>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid-kpi">
        <div
          className="card card-pad"
          style={{
            background: 'linear-gradient(145deg, #0F172A 0%, #1E293B 100%)',
            color: '#FFFFFF',
            border: '1px solid rgba(212, 175, 55, 0.3)',
            boxShadow: '0 10px 24px rgba(15, 23, 42, 0.12)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', color: '#FDE68A', fontWeight: 700 }}>
              Total SKUs
            </span>
            <Barcode size={18} color="#FDE68A" />
          </div>
          <div style={{ fontSize: 34, fontWeight: 700, marginTop: 8 }}>{kpis.totalSkus.toLocaleString()}</div>
          <div style={{ fontSize: 12, color: '#CBD5E1', marginTop: 4 }}>
            {kpis.totalStyles.toLocaleString()} Unique Garment Styles
          </div>
        </div>

        <div className="card card-pad" style={{ borderTop: '3px solid #2563EB' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'var(--text-muted)', fontWeight: 700 }}>
              Label Templates
            </span>
            <Tag size={18} color="#2563EB" />
          </div>
          <div style={{ fontSize: 34, fontWeight: 700, marginTop: 8 }}>{kpis.totalTemplates.toLocaleString()}</div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
            LSDX &amp; Custom Studio Designs
          </div>
        </div>

        <div className="card card-pad" style={{ borderTop: '3px solid #D97706' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'var(--text-muted)', fontWeight: 700 }}>
              Product Photographs
            </span>
            <Camera size={18} color="#D97706" />
          </div>
          <div style={{ fontSize: 34, fontWeight: 700, marginTop: 8 }}>{kpis.totalImages.toLocaleString()}</div>
          <div style={{ fontSize: 12, color: '#B45309', marginTop: 4 }}>
            {kpis.missingImages.toLocaleString()} styles missing photos
          </div>
        </div>

        <div className="card card-pad" style={{ borderTop: '3px solid #059669' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'var(--text-muted)', fontWeight: 700 }}>
              Data Verification
            </span>
            <ShieldCheck size={18} color="#059669" />
          </div>
          <div style={{ fontSize: 34, fontWeight: 700, marginTop: 8 }}>{kpis.needsReviewStyles}</div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
            {kpis.duplicateSkus} duplicate SKUs flagged
          </div>
        </div>
      </div>

      {/* Recharts Analytics Section */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 20 }}>
        {/* Production & SKU Trends */}
        <div className="card card-pad">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <div>
              <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>Production &amp; SKU Trends</h3>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Live SKUs vs Styles across top brands</div>
            </div>
            <TrendingUp size={17} color="#2563EB" />
          </div>
          {trendData.length === 0 ? (
            <div style={{ padding: 36, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
              No brand trend data available.
            </div>
          ) : (
            <div style={{ width: '100%', height: 260 }}>
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={trendData} margin={{ top: 10, right: 12, left: -12, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                  <XAxis dataKey="shortName" tick={{ fontSize: 11, fill: '#6B7280' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#6B7280' }} />
                  <Tooltip
                    formatter={(val, name) => [val.toLocaleString(), name]}
                    labelFormatter={(_, payload) => payload?.[0]?.payload?.name || ''}
                    contentStyle={{ borderRadius: 8, border: '1px solid #E5E7EB', fontSize: 12 }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="skus" name="SKUs" fill="#2563EB" radius={[6, 6, 0, 0]} barSize={24} />
                  <Line type="monotone" dataKey="styles" name="Styles" stroke="#D97706" strokeWidth={2.5} dot={{ r: 4 }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* SKU by Category Donut + Quick Insights */}
        <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>SKU by Category</h3>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Distribution across {donutData.length} categories</div>
            </div>
            <Layers size={17} color="#6D28D9" />
          </div>

          {donutData.length === 0 ? (
            <div style={{ padding: 36, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
              No category data available.
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <div style={{ width: 210, height: 210, flexShrink: 0, margin: '0 auto' }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={donutData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={82}
                      paddingAngle={2}
                    >
                      {donutData.map((_, idx) => (
                        <Cell key={idx} fill={DONUT_COLORS[idx % DONUT_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val) => `${Number(val).toLocaleString()} SKUs`} />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div style={{ flex: 1, minWidth: 160, display: 'flex', flexDirection: 'column', gap: 6 }}>
                {donutData.slice(0, 6).map((c, idx) => (
                  <div
                    key={c.name}
                    onClick={() => navigate(`/catalogue?category=${encodeURIComponent(c.name)}`)}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 12.5,
                      padding: '4px 6px',
                      borderRadius: 6,
                      cursor: 'pointer',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 600 }}>
                      <span
                        style={{
                          width: 9,
                          height: 9,
                          borderRadius: '50%',
                          background: DONUT_COLORS[idx % DONUT_COLORS.length],
                        }}
                      />
                      {c.name}
                    </span>
                    <span className="mono">{c.value.toLocaleString()}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Quick Insights Bar */}
          <div
            style={{
              marginTop: 'auto',
              padding: '10px 12px',
              borderRadius: 10,
              background: '#FAF9F5',
              border: '1px solid var(--border-subtle)',
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: 8,
              textAlign: 'center',
              fontSize: 12,
            }}
          >
            <div>
              <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>Photo Coverage</div>
              <div style={{ fontWeight: 700, color: '#0F766E' }}>{photoCoveragePct}%</div>
            </div>
            <div>
              <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>Missing Photos</div>
              <div style={{ fontWeight: 700, color: '#B45309' }}>{kpis.missingImages.toLocaleString()}</div>
            </div>
            <div>
              <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>Print Jobs</div>
              <div style={{ fontWeight: 700, color: '#2563EB' }}>{kpis.totalPrintJobs.toLocaleString()}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Garment Categories Visual Cards */}
      <div className="card card-pad">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div>
            <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>Garment Categories</h3>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Live style and SKU counts by apparel segment</div>
          </div>
          <button className="btn btn-sm btn-outline" onClick={() => navigate('/categories')}>
            Explore All
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: 14 }}>
          {featuredCategories.map((cat) => {
            const vis = CATEGORY_VISUALS[cat.name] || CATEGORY_VISUALS.Shirts;
            return (
              <div
                key={cat.name}
                onClick={() => navigate(`/catalogue?category=${encodeURIComponent(cat.name)}`)}
                style={{
                  borderRadius: 12,
                  overflow: 'hidden',
                  cursor: 'pointer',
                  background: vis.gradient,
                  color: '#FFFFFF',
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  minHeight: 124,
                  boxShadow: '0 6px 16px rgba(15, 23, 42, 0.12)',
                  transition: 'transform 0.18s ease',
                }}
                onMouseEnter={(e) => { e.currentTarget.style.transform = 'translateY(-3px)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.transform = 'translateY(0)'; }}
              >
                <div>
                  <div style={{ fontSize: 10.5, textTransform: 'uppercase', letterSpacing: '0.1em', color: vis.accent, fontWeight: 700 }}>
                    {vis.tag}
                  </div>
                  <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>{cat.name}</div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14, fontSize: 12, color: '#E2E8F0' }}>
                  <span><strong>{cat.styles}</strong> Styles</span>
                  <span className="mono"><strong>{cat.skus.toLocaleString()}</strong> SKUs</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Brand Universe Table */}
      <div className="card card-pad">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
          <div>
            <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>Brand Universe Breakdown</h3>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Click any brand to open its product catalogue</div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <div style={{ position: 'relative' }}>
              <Search size={13} style={{ position: 'absolute', left: 9, top: 10, color: 'var(--text-muted)' }} />
              <input
                className="input"
                style={{ paddingLeft: 28, width: 190 }}
                placeholder="Filter brand..."
                value={brandQuery}
                onChange={(e) => setBrandQuery(e.target.value)}
              />
            </div>
            <button className="btn btn-sm btn-outline" onClick={() => navigate('/brands')}>
              View All
            </button>
          </div>
        </div>

        {filteredBrands.length === 0 ? (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
            No brands match &ldquo;{brandQuery}&rdquo;.
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Brand</th>
                  <th>Total Styles</th>
                  <th>Total SKUs</th>
                  <th>Label Templates</th>
                </tr>
              </thead>
              <tbody>
                {filteredBrands.map((b) => (
                  <tr key={b._id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/catalogue?brand=${encodeURIComponent(b._id)}`)}>
                    <td style={{ fontWeight: 600 }}>{b._id}</td>
                    <td>{b.styles}</td>
                    <td className="mono">{b.skus.toLocaleString()}</td>
                    <td>{b.templates}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Recent Activity */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 20 }}>
        <div className="card card-pad">
          <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 12 }}>Recent Import Jobs</h3>
          {recentImports.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No import jobs recorded yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {recentImports.map((imp) => (
                <div
                  key={imp._id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '10px 12px',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 8,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{imp.filename}</div>
                    <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {imp.jobId} &bull; {imp.summary?.totalFilesProcessed || 0} files
                    </div>
                  </div>
                  <span className={`badge ${imp.status === 'completed' ? 'badge-success' : 'badge-warning'}`}>
                    {imp.status === 'completed' ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />} {imp.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card card-pad">
          <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 12 }}>Recent Label Print Jobs</h3>
          {recentPrints.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              No label print jobs yet. Open Label Studio or Bulk Print to start.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {recentPrints.map((pj) => (
                <div
                  key={pj._id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '10px 12px',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 8,
                  }}
                >
                  <div>
                    <div className="mono" style={{ fontSize: 12.5, fontWeight: 600 }}>{pj.jobNumber}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      {pj.totalSkus} SKUs &bull; {pj.totalLabels} labels &bull; {pj.printerName}
                    </div>
                  </div>
                  {pj.pdfUrl && (
                    <a href={resolveAssetUrl(pj.pdfUrl)} target="_blank" rel="noreferrer" className="btn btn-sm btn-outline">
                      <Printer size={12} /> PDF
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
