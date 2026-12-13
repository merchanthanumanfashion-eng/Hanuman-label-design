import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Printer, Tag } from 'lucide-react';
import api, { resolveAssetUrl } from '../services/api';
import ColourSwatch from '../components/ColourSwatch';

export default function SkuExplorerPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [skus, setSkus] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [brands, setBrands] = useState([]);
  const [q, setQ] = useState(searchParams.get('q') || '');
  const [brand, setBrand] = useState('');
  const [onlyDuplicates, setOnlyDuplicates] = useState(false);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/catalog/filters').then((r) => setBrands(r.data.brands || [])).catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    api.get('/catalog/skus', {
      params: {
        q: q || undefined,
        brand: brand || undefined,
        isDuplicate: onlyDuplicates ? 'true' : undefined,
        page,
        limit: 50
      }
    })
      .then((res) => {
        setSkus(res.data.skus || []);
        setPagination(res.data.pagination || { page: 1, pages: 1, total: 0 });
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [q, brand, onlyDuplicates, page]);

  const quickPrint = async (sku) => {
    try {
      const res = await api.post('/labels/print', { items: [{ skuRef: sku._id, quantity: 1 }] });
      if (res.data.job?.pdfUrl) window.open(resolveAssetUrl(res.data.job.pdfUrl), '_blank');
    } catch (err) {
      alert(err.response?.data?.error || 'Print failed');
    }
  };

  return (
    <div>
      <div className="editorial-header">
        <div>
          <div className="editorial-kicker">Granular Inventory</div>
          <h1 className="editorial-title">SKU Explorer</h1>
          <p className="editorial-subtitle">{pagination.total.toLocaleString()} SKU records indexed across MongoDB.</p>
        </div>
      </div>

      <div className="card card-pad" style={{ marginBottom: 20, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          className="input"
          style={{ minWidth: 260, flex: 1 }}
          placeholder="Search SKU Code, Seller SKU, SKU ID, VAN, Colour..."
          value={q}
          onChange={(e) => { setQ(e.target.value); setPage(1); }}
        />
        <select className="select" value={brand} onChange={(e) => { setBrand(e.target.value); setPage(1); }}>
          <option value="">All Brands</option>
          {brands.map((b) => <option key={b} value={b}>{b}</option>)}
        </select>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
          <input type="checkbox" checked={onlyDuplicates} onChange={(e) => { setOnlyDuplicates(e.target.checked); setPage(1); }} />
          Duplicates Only
        </label>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Brand</th>
                <th>SKU Code</th>
                <th>Seller SKU</th>
                <th>Style Code</th>
                <th>Colour</th>
                <th>Size</th>
                <th>MRP</th>
                <th>Source</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={9} style={{ textAlign: 'center', padding: 30 }}>Loading SKUs...</td></tr>
              ) : skus.map((sk) => (
                <tr key={sk._id}>
                  <td style={{ fontWeight: 600 }}>{sk.brand}</td>
                  <td className="mono" style={{ fontWeight: 600 }}>{sk.skuCode}</td>
                  <td className="mono" style={{ fontSize: 12 }}>{sk.sellerSkuCode || '—'}</td>
                  <td
                    className="mono"
                    style={{ color: 'var(--accent-blue)', cursor: 'pointer' }}
                    onClick={() => sk.styleRef?._id && navigate(`/product/${sk.styleRef._id}`)}
                  >
                    {sk.styleCode}
                  </td>
                  <td><ColourSwatch colour={sk.colour} size={11} /></td>
                  <td><span className="badge badge-neutral">{sk.size}</span></td>
                  <td className="mono">{sk.mrp ? `₹${sk.mrp}` : '—'}</td>
                  <td>
                    <span className={`badge ${sk.sourceType === 'excel' ? 'badge-success' : 'badge-blue'}`}>
                      {sk.sourceType}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button className="btn btn-sm btn-outline" onClick={() => navigate(`/label-studio?sku=${encodeURIComponent(sk.skuCode)}`)} title="Label Studio">
                        <Tag size={12} />
                      </button>
                      <button
                        className="btn btn-sm btn-blue"
                        onClick={() => navigate(`/label-studio?sku=${encodeURIComponent(sk.skuCode)}&print=1`)}
                        title="Print in Label Studio"
                      >
                        <Printer size={12} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {pagination.pages > 1 && (
        <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginTop: 20, alignItems: 'center' }}>
          <button className="btn btn-outline btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span style={{ fontSize: 13 }}>Page {pagination.page} of {pagination.pages}</span>
          <button className="btn btn-outline btn-sm" disabled={page >= pagination.pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </div>
  );
}
