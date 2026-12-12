import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Grid, List, Printer, Tag, Filter, CheckSquare, Square } from 'lucide-react';
import api from '../services/api';
import ColourSwatch from '../components/ColourSwatch';

function getCardImageUrl(st) {
  const raw = st?.cloudinaryUrl || st?.primaryImage || '';
  if (!raw) return '';
  if (raw.includes('res.cloudinary.com') && raw.includes('/upload/') && !raw.includes('/upload/f_auto,q_auto')) {
    return raw.replace('/upload/', '/upload/f_auto,q_auto,w_400/');
  }
  return raw;
}

export default function ProductCataloguePage({ mode = 'catalogue' }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const [styles, setStyles] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [filtersMeta, setFiltersMeta] = useState({ brands: [], categories: [], colours: [], sizes: [], companies: [], statuses: [] });
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState(mode === 'styles' ? 'list' : 'grid');
  const [selectedIds, setSelectedIds] = useState(new Set());

  const [filters, setFilters] = useState({
    brand: searchParams.get('brand') || '',
    category: searchParams.get('category') || '',
    company: searchParams.get('company') || '',
    status: searchParams.get('status') || '',
    colour: searchParams.get('colour') || '',
    size: searchParams.get('size') || '',
    skuCode: searchParams.get('skuCode') || '',
    labelAvailability: searchParams.get('labelAvailability') || '',
    q: searchParams.get('q') || '',
    sort: 'styleName',
    order: 'asc',
    page: 1
  });

  useEffect(() => {
    api.get('/catalog/filters').then((r) => setFiltersMeta(r.data)).catch(() => {});
  }, []);

  useEffect(() => {
    setFilters((prev) => ({
      ...prev,
      brand: searchParams.get('brand') || prev.brand,
      category: searchParams.get('category') || prev.category
    }));
  }, [searchParams]);

  useEffect(() => {
    setLoading(true);
    const params = {};
    Object.entries(filters).forEach(([k, v]) => {
      if (v) params[k] = v;
    });
    api.get('/catalog/styles', { params })
      .then((res) => {
        setStyles(res.data.styles || []);
        setPagination(res.data.pagination || { page: 1, pages: 1, total: 0 });
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [filters]);

  const toggleSelect = (id, e) => {
    e.stopPropagation();
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const updateFilter = (key, val) => {
    setFilters((prev) => ({ ...prev, [key]: val, page: 1 }));
    if (key === 'brand' || key === 'category' || key === 'company' || key === 'status') {
      const nextParams = new URLSearchParams(searchParams);
      if (val) nextParams.set(key, val);
      else nextParams.delete(key);
      setSearchParams(nextParams);
    }
  };

  return (
    <div>
      <div className="editorial-header">
        <div>
          <div className="editorial-kicker">{mode === 'styles' ? 'Style Intelligence' : 'Visual Merchandising'}</div>
          <h1 className="editorial-title">{mode === 'styles' ? 'Style Explorer' : 'Product Catalogue'}</h1>
          <p className="editorial-subtitle">
            {pagination.total > 0
              ? `Showing ${(pagination.page - 1) * (pagination.limit || 24) + 1}–${Math.min(pagination.page * (pagination.limit || 24), pagination.total)} of ${pagination.total} garment styles`
              : 'Showing 0 garment styles'}
            {filters.brand ? ` in ${filters.brand}` : ''}
            {filters.company ? ` • ${filters.company}` : ''}
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          {selectedIds.size > 0 && (
            <button
              className="btn btn-blue"
              onClick={() => navigate(`/bulk-print?styles=${Array.from(selectedIds).join(',')}`)}
            >
              <Printer size={15} /> Print Selected ({selectedIds.size})
            </button>
          )}
          <div style={{ display: 'flex', border: '1px solid var(--border-subtle)', borderRadius: 6, overflow: 'hidden' }}>
            <button
              className={`btn btn-sm ${viewMode === 'grid' ? 'btn-primary' : 'btn-outline'}`}
              style={{ border: 'none', borderRadius: 0 }}
              onClick={() => setViewMode('grid')}
              title="Grid View"
            >
              <Grid size={15} />
            </button>
            <button
              className={`btn btn-sm ${viewMode === 'list' ? 'btn-primary' : 'btn-outline'}`}
              style={{ border: 'none', borderRadius: 0 }}
              onClick={() => setViewMode('list')}
              title="Compact List View"
            >
              <List size={15} />
            </button>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="card card-pad" style={{ marginBottom: 22 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 10 }}>
          <Filter size={13} /> FILTERS &amp; SORTING
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
          <input
            className="input"
            placeholder="Style ID / Name..."
            value={filters.q}
            onChange={(e) => updateFilter('q', e.target.value)}
          />
          <select className="select" value={filters.company} onChange={(e) => updateFilter('company', e.target.value)}>
            <option value="">All Companies</option>
            {(filtersMeta.companies || []).map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select className="select" value={filters.status} onChange={(e) => updateFilter('status', e.target.value)}>
            <option value="">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Draft">Draft</option>
            <option value="Marketplace - Rejects">Rejects</option>
          </select>
          <select className="select" value={filters.brand} onChange={(e) => updateFilter('brand', e.target.value)}>
            <option value="">All Brands</option>
            {filtersMeta.brands.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
          <select className="select" value={filters.category} onChange={(e) => updateFilter('category', e.target.value)}>
            <option value="">All Categories</option>
            {filtersMeta.categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select className="select" value={filters.colour} onChange={(e) => updateFilter('colour', e.target.value)}>
            <option value="">All Colours</option>
            {filtersMeta.colours.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select className="select" value={filters.size} onChange={(e) => updateFilter('size', e.target.value)}>
            <option value="">All Sizes</option>
            {filtersMeta.sizes.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <input
            className="input"
            placeholder="SKU Code / VAN..."
            value={filters.skuCode}
            onChange={(e) => updateFilter('skuCode', e.target.value)}
          />
          <select className="select" value={filters.labelAvailability} onChange={(e) => updateFilter('labelAvailability', e.target.value)}>
            <option value="">Label Availability</option>
            <option value="available">Has Label Template</option>
            <option value="missing">Missing Label</option>
          </select>
          <select
            className="select"
            value={`${filters.sort}:${filters.order}`}
            onChange={(e) => {
              const [sort, order] = e.target.value.split(':');
              setFilters((p) => ({ ...p, sort, order, page: 1 }));
            }}
          >
            <option value="styleName:asc">Name (A-Z)</option>
            <option value="skuCount:desc">Most SKUs</option>
            <option value="mrpMax:desc">Highest MRP</option>
            <option value="brand:asc">Brand (A-Z)</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div style={{ padding: 48, textAlign: 'center', color: 'var(--text-secondary)' }}>Loading catalogue...</div>
      ) : styles.length === 0 ? (
        <div className="card card-pad" style={{ textAlign: 'center', padding: 48 }}>
          <div style={{ fontSize: 16, fontWeight: 600 }}>No matching styles found</div>
          <p style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 6 }}>Try clearing one or more filters.</p>
          <button
            className="btn btn-outline"
            style={{ marginTop: 14 }}
            onClick={() => setFilters({ brand: '', category: '', company: '', status: '', colour: '', size: '', skuCode: '', labelAvailability: '', q: '', sort: 'styleName', order: 'asc', page: 1 })}
          >
            Reset Filters
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid-catalogue">
          {styles.map((st) => {
            const isSelected = selectedIds.has(st._id);
            return (
              <div
                key={st._id}
                className="card"
                onClick={() => navigate(`/product/${st._id}`)}
                style={{
                  overflow: 'hidden',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  borderColor: isSelected ? 'var(--accent-blue)' : 'var(--border-subtle)'
                }}
              >
                <div style={{ height: 240, background: '#EFECE5', position: 'relative', overflow: 'hidden' }}>
                  {getCardImageUrl(st) ? (
                    <img src={getCardImageUrl(st)} alt={st.styleName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    <div style={{
                      height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                      padding: 20, textAlign: 'center', background: 'linear-gradient(145deg, #EFECE5, #E4E0D6)'
                    }}>
                      <div style={{ fontSize: 10, letterSpacing: '0.18em', color: 'var(--text-muted)' }}>{st.brand}</div>
                      <div className="mono" style={{ fontSize: 15, fontWeight: 700, marginTop: 6 }}>{st.styleCode}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>No photograph in archive</div>
                    </div>
                  )}

                  <button
                    onClick={(e) => toggleSelect(st._id, e)}
                    style={{
                      position: 'absolute', top: 10, left: 10, background: 'rgba(255,255,255,0.9)',
                      border: 'none', borderRadius: 6, padding: 5, cursor: 'pointer', display: 'flex'
                    }}
                    title="Select for bulk printing"
                  >
                    {isSelected ? <CheckSquare size={16} color="#2563EB" /> : <Square size={16} color="#555961" />}
                  </button>

                  <span
                    className={`badge ${st.labelTemplateCount > 0 ? 'badge-success' : 'badge-warning'}`}
                    style={{ position: 'absolute', top: 10, right: 10, background: 'rgba(255,255,255,0.94)' }}
                  >
                    <Tag size={10} /> {st.labelTemplateCount > 0 ? `${st.labelTemplateCount} Labels` : 'No Label'}
                  </span>
                  {st.status && st.status !== 'Active' && (
                    <span
                      className={`badge ${st.status === 'Draft' ? 'badge-neutral' : 'badge-danger'}`}
                      style={{ position: 'absolute', bottom: 10, left: 10, background: 'rgba(255,255,255,0.95)' }}
                    >
                      {st.status}
                    </span>
                  )}
                </div>

                <div className="card-pad" style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.12em', color: 'var(--accent-blue)' }}>{st.brand}</span>
                    <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>ID: {st.styleId}</span>
                  </div>

                  <div style={{ fontSize: 15, fontWeight: 700, lineHeight: 1.25 }}>{st.styleName}</div>
                  <div className="mono" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{st.styleCode} • {st.articleType}</div>

                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
                    {(st.colours || []).slice(0, 4).map((c) => (
                      <ColourSwatch key={c} colour={c} size={11} showLabel={false} />
                    ))}
                    {(st.colours || []).length > 4 && (
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>+{st.colours.length - 4}</span>
                    )}
                  </div>

                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                    Sizes: <span className="mono">{(st.sizes || []).length > 0 ? st.sizes.join(', ') : '—'}</span>
                  </div>

                  <div style={{ marginTop: 'auto', paddingTop: 10, borderTop: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontWeight: 700, fontSize: 14 }}>
                      {st.mrpMax > 0 ? `₹${st.mrpMin === st.mrpMax ? st.mrpMax : `${st.mrpMin}–${st.mrpMax}`}` : 'MRP Unverified'}
                    </span>
                    <span className="badge badge-neutral">{st.skuCount} SKUs • {(st.sizes || []).length} Sizes</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Photo</th>
                  <th>Brand</th>
                  <th>Style Code / ID</th>
                  <th>Style Name</th>
                  <th>Category</th>
                  <th>Colours</th>
                  <th>Sizes</th>
                  <th>MRP</th>
                  <th>SKUs</th>
                  <th>Labels</th>
                </tr>
              </thead>
              <tbody>
                {styles.map((st) => (
                  <tr key={st._id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/product/${st._id}`)}>
                    <td>
                      {getCardImageUrl(st) ? (
                        <img src={getCardImageUrl(st)} alt={st.styleCode} style={{ width: 40, height: 48, objectFit: 'cover', borderRadius: 4 }} />
                      ) : (
                        <div style={{ width: 40, height: 48, background: '#EFECE5', borderRadius: 4, fontSize: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#8B9098' }}>N/A</div>
                      )}
                    </td>
                    <td style={{ fontWeight: 600 }}>{st.brand}</td>
                    <td>
                      <div className="mono" style={{ fontWeight: 600 }}>{st.styleCode}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{st.styleId}</div>
                    </td>
                    <td>{st.styleName}</td>
                    <td>{st.category}</td>
                    <td>{(st.colours || []).length}</td>
                    <td>{(st.sizes || []).join(', ')}</td>
                    <td className="mono">{st.mrpMax > 0 ? `₹${st.mrpMax}` : '—'}</td>
                    <td className="mono">{st.skuCount}</td>
                    <td>
                      <span className={`badge ${st.labelTemplateCount > 0 ? 'badge-success' : 'badge-warning'}`}>
                        {st.labelTemplateCount}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Pagination */}
      {pagination.pages > 1 && (
        <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginTop: 26, alignItems: 'center' }}>
          <button
            className="btn btn-outline btn-sm"
            disabled={pagination.page <= 1}
            onClick={() => setFilters((p) => ({ ...p, page: p.page - 1 }))}
          >
            Previous
          </button>
          <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            Page {pagination.page} of {pagination.pages}
          </span>
          <button
            className="btn btn-outline btn-sm"
            disabled={pagination.page >= pagination.pages}
            onClick={() => setFilters((p) => ({ ...p, page: p.page + 1 }))}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
