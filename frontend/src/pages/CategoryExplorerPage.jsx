import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import api, { optimizeCloudinaryUrl } from '../services/api';

export default function CategoryExplorerPage() {
  const [categories, setCategories] = useState([]);
  const [brandFilter, setBrandFilter] = useState('');
  const [brands, setBrands] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    api.get('/catalog/filters').then((r) => setBrands(r.data.brands || [])).catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    api.get('/catalog/categories', { params: brandFilter ? { brand: brandFilter } : {} })
      .then((res) => setCategories(res.data.categories || []))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [brandFilter]);

  return (
    <div>
      <div className="editorial-header">
        <div>
          <div className="editorial-kicker">Taxonomy &amp; Merchandising</div>
          <h1 className="editorial-title">Product Categories</h1>
          <p className="editorial-subtitle">
            Automatically identified from Excel article types, LSDX product tags, and folder structures.
          </p>
        </div>
        <select className="select" value={brandFilter} onChange={(e) => setBrandFilter(e.target.value)}>
          <option value="">All Brands</option>
          {brands.map((b) => <option key={b} value={b}>{b}</option>)}
        </select>
      </div>

      {loading ? (
        <div style={{ padding: 40, color: 'var(--text-secondary)' }}>Loading categories...</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: 20 }}>
          {categories.map((cat) => (
            <div
              key={cat.category}
              className="card card-pad"
              style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 14 }}
              onClick={() => navigate(`/catalogue?category=${encodeURIComponent(cat.category)}${brandFilter ? `&brand=${encodeURIComponent(brandFilter)}` : ''}`)}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <h2 style={{ fontFamily: 'var(--font-editorial)', fontSize: 28, lineHeight: 1.1 }}>{cat.category}</h2>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                    {cat.brands.length} Brands • {cat.colourCount} Colours
                  </div>
                </div>
                <span className="badge badge-blue">{cat.styleCount} Styles</span>
              </div>

              {cat.photos?.length > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
                  {cat.photos.map((p, idx) => (
                    <img key={idx} src={optimizeCloudinaryUrl(p, 240)} alt={cat.category} loading="lazy" style={{ width: '100%', height: 68, objectFit: 'cover', borderRadius: 6 }} />
                  ))}
                </div>
              )}

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {cat.subcategories.slice(0, 4).map((sub) => (
                  <span key={sub} className="badge badge-neutral">{sub}</span>
                ))}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5, paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}>
                <span><strong>{cat.skuCount}</strong> SKUs • Sizes: {cat.sizes.slice(0, 5).join(', ')}</span>
                <span style={{ color: 'var(--accent-blue)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  Browse <ArrowRight size={13} />
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
