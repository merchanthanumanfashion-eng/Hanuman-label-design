import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Tag, Layers, Barcode, Printer, Building2 } from 'lucide-react';
import api from '../services/api';

const MANUFACTURER_HOUSES = [
  {
    id: 'hanuman-fashion',
    name: 'Hanuman Fashion',
    mfdName: 'HANUMAN FASHION',
    accentColor: '#2563EB',
    bannerImage: 'https://res.cloudinary.com/dordxhzd/image/upload/v1796715467/brand_universe/hanuman_fashion.jpg',
    brands: [
      { key: 'CAZZBA', label: 'Cazzba', aliases: ['CAZZBA'] },
      { key: 'RESLAG', label: 'Reslag', aliases: ['RESLAG'] },
      { key: 'ROADSTER', label: 'Roadster', aliases: ['ROADSTER'] },
      { key: 'SZTORI', label: 'Sztori', aliases: ['SZTORI'] },
      { key: 'MAST & HARBOUR', label: 'Mast & Harbour', aliases: ['MAST & HARBOUR', 'MAST&HARBOUR'] }
    ]
  },
  {
    id: 'cr-creation',
    name: 'CR Creation',
    mfdName: 'CR CREATION',
    accentColor: '#1F2937',
    bannerImage: 'https://res.cloudinary.com/dordxhzd/image/upload/v1796715468/brand_universe/cr_creation.jpg',
    brands: [
      { key: 'CARBONN CLOTH', label: 'Carbon Cloth', aliases: ['CARBONN CLOTH', 'CARBON CLOTH'] }
    ]
  },
  {
    id: 'maruthi-fashion',
    name: 'Maruthi Fashion',
    mfdName: 'MARUTHI FASHION',
    accentColor: '#BE123C',
    bannerImage: 'https://res.cloudinary.com/dordxhzd/image/upload/v1796715471/brand_universe/maruthi_fashion.jpg',
    brands: [
      { key: 'HERE&NOW', label: 'Here&Now', aliases: ['HERE&NOW', 'HERE & NOW'] },
      { key: 'ROUGH & READY', label: 'Rough & Ready', aliases: ['ROUGH & READY', 'ROUGH&READY'] }
    ]
  },
  {
    id: 'star-fashion',
    name: 'Star Fashion',
    mfdName: 'STAR FASHION',
    accentColor: '#0369A1',
    bannerImage: 'https://res.cloudinary.com/dordxhzd/image/upload/v1796715470/brand_universe/star_fashion.jpg',
    brands: [
      { key: 'MODA RAPIDO', label: 'Moda Rapido', aliases: ['MODA RAPIDO'] }
    ]
  }
];

function normalizeBrandKey(val) {
  return String(val || '').trim().toUpperCase().replace(/\s*&\s*/g, '&').replace(/\s+/g, ' ');
}

export default function BrandUniversePage() {
  const [brands, setBrands] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedHouseId, setSelectedHouseId] = useState(null);
  const [failedBanners, setFailedBanners] = useState({});
  const navigate = useNavigate();

  useEffect(() => {
    api.get('/catalog/brands')
      .then((res) => setBrands(res.data.brands || []))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const brandLookup = useMemo(() => {
    const map = new Map();
    brands.forEach((b) => {
      map.set(normalizeBrandKey(b.name), b);
    });
    return map;
  }, [brands]);

  const housesWithStats = useMemo(() => {
    return MANUFACTURER_HOUSES.map((house) => {
      const resolvedBrands = house.brands.map((def) => {
        let matched = null;
        for (const alias of def.aliases) {
          const hit = brandLookup.get(normalizeBrandKey(alias));
          if (hit) {
            matched = hit;
            break;
          }
        }
        return {
          ...def,
          dbBrand: matched,
          queryName: matched?.name || def.key,
          styleCount: matched?.styleCount || 0,
          skuCount: matched?.skuCount || 0,
          templateCount: matched?.templateCount || 0,
          categories: matched?.categories || [],
          coverImage: matched?.coverImage || '',
          accentColor: matched?.accentColor || house.accentColor
        };
      });

      const totalStyles = resolvedBrands.reduce((sum, b) => sum + b.styleCount, 0);
      const totalSkus = resolvedBrands.reduce((sum, b) => sum + b.skuCount, 0);
      const totalTemplates = resolvedBrands.reduce((sum, b) => sum + b.templateCount, 0);
      const coverImage = resolvedBrands.find((b) => b.coverImage)?.coverImage || '';

      return {
        ...house,
        resolvedBrands,
        totalStyles,
        totalSkus,
        totalTemplates,
        coverImage
      };
    });
  }, [brandLookup]);

  const selectedHouse = housesWithStats.find((h) => h.id === selectedHouseId) || null;

  return (
    <div>
      <div className="editorial-header">
        <div>
          <div className="editorial-kicker">
            {selectedHouse ? `Manufacturer House • Mfd. & Pkd. By: ${selectedHouse.mfdName}` : 'Portfolio Architecture'}
          </div>
          <h1 className="editorial-title">
            {selectedHouse ? selectedHouse.name : 'Brand Universe'}
          </h1>
          <p className="editorial-subtitle">
            {selectedHouse
              ? `${selectedHouse.resolvedBrands.length} brand${selectedHouse.resolvedBrands.length === 1 ? '' : 's'} under ${selectedHouse.name}. Labels printed from these brands use Mfd. & Pkd. By: ${selectedHouse.mfdName}.`
              : 'Select a manufacturer house (Hanuman Fashion, CR Creation, Maruthi Fashion, or Star Fashion) to explore its brands and print labels.'}
          </p>
        </div>
        {selectedHouse && (
          <button
            className="btn btn-outline"
            onClick={() => setSelectedHouseId(null)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <ArrowLeft size={15} /> Back to 4 Houses
          </button>
        )}
      </div>

      {loading ? (
        <div style={{ padding: 40, color: 'var(--text-secondary)' }}>Loading brand universe...</div>
      ) : !selectedHouse ? (
        <div className="grid-brands">
          {housesWithStats.map((house) => (
            <div
              key={house.id}
              className="card"
              onClick={() => setSelectedHouseId(house.id)}
              style={{
                overflow: 'hidden',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                transition: 'transform 0.18s ease, box-shadow 0.18s ease'
              }}
              onMouseEnter={(e) => { e.currentTarget.style.transform = 'translateY(-3px)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.transform = 'translateY(0)'; }}
            >
              {house.bannerImage && !failedBanners[house.id] ? (
                <div style={{
                  width: '100%',
                  height: 185,
                  background: '#F5EFE6',
                  position: 'relative',
                  overflow: 'hidden',
                  borderTopLeftRadius: 'inherit',
                  borderTopRightRadius: 'inherit'
                }}>
                  <img
                    src={house.bannerImage}
                    alt={house.name}
                    onError={() => {
                      console.error(`[BrandUniverse] Failed to load banner for ${house.name}:`, house.bannerImage);
                      setFailedBanners((prev) => ({ ...prev, [house.id]: true }));
                    }}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      objectPosition: 'center',
                      display: 'block'
                    }}
                  />
                </div>
              ) : (
                <div style={{
                  height: 170,
                  background: house.coverImage ? `url(${house.coverImage}) center/cover no-repeat` : 'var(--bg-graphite)',
                  position: 'relative',
                  display: 'flex',
                  alignItems: 'flex-end',
                  padding: 18
                }}>
                  <div style={{
                    position: 'absolute', inset: 0,
                    background: house.coverImage
                      ? 'linear-gradient(to top, rgba(20,21,23,0.9), rgba(20,21,23,0.2))'
                      : `linear-gradient(135deg, ${house.accentColor}44, #141517)`
                  }} />
                  <div style={{ position: 'relative', zIndex: 2, color: '#FFFFFF', width: '100%' }}>
                    <div style={{ fontSize: 10, letterSpacing: '0.18em', textTransform: 'uppercase', color: '#B6BAC2', display: 'flex', alignItems: 'center', gap: 5 }}>
                      <Building2 size={11} /> Mfd. &amp; Pkd. By: {house.mfdName}
                    </div>
                    <div style={{ fontFamily: 'var(--font-editorial)', fontSize: 28, fontWeight: 700, lineHeight: 1.15, marginTop: 4 }}>
                      {house.name}
                    </div>
                  </div>
                </div>
              )}

              <div className="card-pad" style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 14 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, textAlign: 'center', padding: '10px 0', borderBottom: '1px solid var(--border-subtle)' }}>
                  <div>
                    <div style={{ fontSize: 18, fontWeight: 700 }}>{house.totalStyles}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                      <Layers size={11} /> Styles
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 18, fontWeight: 700 }}>{house.totalSkus}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                      <Barcode size={11} /> SKUs
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 18, fontWeight: 700 }}>{house.resolvedBrands.length}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                      <Tag size={11} /> Brands
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {house.resolvedBrands.map((b) => (
                    <span key={b.key} className="badge badge-neutral">{b.label}</span>
                  ))}
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13, fontWeight: 600, color: 'var(--accent-blue)' }}>
                  <span>Open {house.name}</span>
                  <ArrowRight size={15} />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid-brands">
          {selectedHouse.resolvedBrands.map((brand) => (
            <div
              key={brand.key}
              className="card"
              onClick={() => navigate(`/catalogue?brand=${encodeURIComponent(brand.queryName)}`)}
              style={{
                overflow: 'hidden',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                transition: 'transform 0.18s ease, box-shadow 0.18s ease'
              }}
              onMouseEnter={(e) => { e.currentTarget.style.transform = 'translateY(-3px)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.transform = 'translateY(0)'; }}
            >
              <div style={{
                height: 170,
                background: brand.coverImage ? `url(${brand.coverImage}) center/cover no-repeat` : 'var(--bg-graphite)',
                position: 'relative',
                display: 'flex',
                alignItems: 'flex-end',
                padding: 18
              }}>
                <div style={{
                  position: 'absolute', inset: 0,
                  background: brand.coverImage
                    ? 'linear-gradient(to top, rgba(20,21,23,0.88), rgba(20,21,23,0.15))'
                    : `linear-gradient(135deg, ${brand.accentColor || '#2563EB'}33, #141517)`
                }} />
                <div style={{ position: 'relative', zIndex: 2, color: '#FFFFFF', width: '100%' }}>
                  <div style={{ fontSize: 10, letterSpacing: '0.18em', textTransform: 'uppercase', color: '#B6BAC2' }}>
                    Mfd. &amp; Pkd. By: {selectedHouse.mfdName}
                  </div>
                  <div style={{ fontFamily: 'var(--font-editorial)', fontSize: 28, fontWeight: 700, lineHeight: 1.1, marginTop: 4 }}>
                    {brand.label}
                  </div>
                </div>
              </div>

              <div className="card-pad" style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 14 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, textAlign: 'center', padding: '10px 0', borderBottom: '1px solid var(--border-subtle)' }}>
                  <div>
                    <div style={{ fontSize: 18, fontWeight: 700 }}>{brand.styleCount}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                      <Layers size={11} /> Styles
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 18, fontWeight: 700 }}>{brand.skuCount}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                      <Barcode size={11} /> SKUs
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 18, fontWeight: 700 }}>{brand.templateCount}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                      <Tag size={11} /> Labels
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {(brand.categories || []).slice(0, 4).map((cat) => (
                    <span key={cat} className="badge badge-neutral">{cat}</span>
                  ))}
                  {(!brand.categories || brand.categories.length === 0) && (
                    <span className="badge badge-neutral">Apparel</span>
                  )}
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 13, fontWeight: 600, color: 'var(--accent-blue)' }}>
                    <span>Open Catalogue</span>
                    <ArrowRight size={15} />
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
