import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Printer, Tag, CheckCircle2, AlertTriangle, ExternalLink } from 'lucide-react';
import api, { resolveAssetUrl, optimizeCloudinaryUrl } from '../services/api';
import ColourSwatch from '../components/ColourSwatch';
import BarcodeCanvas from '../components/BarcodeCanvas';

export default function ProductDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [detail, setDetail] = useState(null);
  const [selectedSku, setSelectedSku] = useState(null);
  const [activeImage, setActiveImage] = useState('');
  const [selectedColour, setSelectedColour] = useState('');
  const [selectedSkuIds, setSelectedSkuIds] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('bulkPrintQueue') || '[]');
      return new Set(saved.map((q) => q._id).filter(Boolean));
    } catch {
      return new Set();
    }
  });
  const [printing, setPrinting] = useState(false);
  const [printMsg, setPrintMsg] = useState('');
  const [loading, setLoading] = useState(true);

  const resolveColourImage = (col, data = detail) => {
    if (!data) return '';
    const map = data.colourImages || data.style?.colourImages || {};
    const upper = String(col || '').trim().toUpperCase();
    const mapped = (col && map[col]) || (upper && map[upper]) || '';
    if (mapped) return mapped;
    const matchingSku = (data.skus || []).find(
      (sk) => String(sk.colour || '').trim().toUpperCase() === upper && sk.imageUrl
    );
    if (matchingSku?.imageUrl) return matchingSku.imageUrl;
    const matchingImg = (data.images || []).find(
      (im) => String(im.colour || '').trim().toUpperCase() === upper && (im.cloudinaryUrl || im.urlPath)
    );
    if (matchingImg?.cloudinaryUrl) return matchingImg.cloudinaryUrl;
    if (matchingImg?.urlPath) return matchingImg.urlPath;
    return data.style?.cloudinaryUrl || data.style?.primaryImage || data.images?.[0]?.cloudinaryUrl || data.images?.[0]?.urlPath || '';
  };

  useEffect(() => {
    setLoading(true);
    api.get(`/catalog/styles/${id}`)
      .then((res) => {
        setDetail(res.data);
        const firstSku = res.data.skus?.[0] || null;
        const initialColour = firstSku?.colour || res.data.style?.colours?.[0] || '';
        setSelectedSku(firstSku);
        setSelectedColour(initialColour);
        setActiveImage(resolveColourImage(initialColour, res.data));
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [id]);

  const toggleBulkQueueSku = (skuObj) => {
    if (!skuObj?._id) return;
    let queue = [];
    try {
      queue = JSON.parse(localStorage.getItem('bulkPrintQueue') || '[]');
      if (!Array.isArray(queue)) queue = [];
    } catch {
      queue = [];
    }

    const exists = queue.some((item) => item._id === skuObj._id);
    if (exists) {
      queue = queue.filter((item) => item._id !== skuObj._id);
    } else {
      queue.push({
        ...skuObj,
        styleRef: skuObj.styleRef || detail?.style || undefined,
        quantity: 1
      });
    }
    localStorage.setItem('bulkPrintQueue', JSON.stringify(queue));
    setSelectedSkuIds(new Set(queue.map((q) => q._id).filter(Boolean)));
  };

  const addSkusToBulkQueue = (skuList) => {
    let queue = [];
    try {
      queue = JSON.parse(localStorage.getItem('bulkPrintQueue') || '[]');
      if (!Array.isArray(queue)) queue = [];
    } catch {
      queue = [];
    }
    const map = new Map(queue.map((item) => [item._id, item]));
    for (const sk of skuList) {
      if (sk?._id && !map.has(sk._id)) {
        map.set(sk._id, {
          ...sk,
          styleRef: sk.styleRef || detail?.style || undefined,
          quantity: 1
        });
      }
    }
    const nextQueue = Array.from(map.values());
    localStorage.setItem('bulkPrintQueue', JSON.stringify(nextQueue));
    setSelectedSkuIds(new Set(nextQueue.map((q) => q._id).filter(Boolean)));
  };

  const handlePrintSku = async (sku) => {
    if (!sku) return;
    setPrinting(true);
    setPrintMsg('');
    try {
      const res = await api.post('/labels/print', {
        items: [{ skuRef: sku._id, quantity: 1 }],
        outputFormat: 'pdf'
      });
      setPrintMsg(`Print job ${res.data.job.jobNumber} generated!`);
      if (res.data.job.pdfUrl) {
        window.open(resolveAssetUrl(res.data.job.pdfUrl), '_blank');
      }
    } catch (err) {
      setPrintMsg(err.response?.data?.error || 'Print failed');
    } finally {
      setPrinting(false);
    }
  };

  if (loading) return <div style={{ padding: 40, color: 'var(--text-secondary)' }}>Loading product workspace...</div>;
  if (!detail?.style) return <div style={{ padding: 40 }}>Product not found.</div>;

  const { style, skus, templates, images, colourImages, otherColours = [], matrix } = detail;
  const activeStyleId = String(selectedSku?.styleId || style.styleId || '').trim();
  const mainStyleImg = style.cloudinaryUrl || style.primaryImage;
  const activeColourUrl = resolveColourImage(selectedColour);
  const styleGallery = (style.images || []).filter((u) => String(u || '').includes('res.cloudinary.com') && String(u || '').includes('/products/'));
  const gallery = Array.from(
    new Set(
      (styleGallery.length > 0
        ? [activeColourUrl || mainStyleImg, ...styleGallery]
        : [
            activeColourUrl || mainStyleImg,
            ...((images || [])
              .filter((i) => !selectedColour || !i.colour || String(i.colour).toUpperCase() === String(selectedColour).toUpperCase())
              .map((i) => i.cloudinaryUrl || i.urlPath))
          ]
      ).filter(Boolean)
    )
  );

  return (
    <div>
      <button className="btn btn-outline btn-sm" onClick={() => navigate(-1)} style={{ marginBottom: 18 }}>
        <ArrowLeft size={14} /> Back to Catalogue
      </button>

      {/* Top Split Workspace */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 26, marginBottom: 28 }}>
        {/* Left: Product Photography */}
        <div className="card card-pad">
          <div style={{ height: 420, background: '#EFECE5', borderRadius: 10, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {activeImage ? (
              <img src={optimizeCloudinaryUrl(activeImage, 900)} alt={style.styleName} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
            ) : (
              <div style={{ textAlign: 'center', padding: 30 }}>
                <div style={{ fontSize: 12, letterSpacing: '0.16em', color: 'var(--text-muted)' }}>{style.brand}</div>
                <div className="mono" style={{ fontSize: 22, fontWeight: 700, marginTop: 8 }}>{style.styleCode}</div>
                <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 6 }}>No product photograph imported for this style yet.</div>
              </div>
            )}
          </div>

          {gallery.length > 1 && (
            <div style={{ display: 'flex', gap: 8, marginTop: 12, overflowX: 'auto', paddingBottom: 4 }}>
              {gallery.map((src) => (
                <img
                  key={src}
                  src={optimizeCloudinaryUrl(src, 160)}
                  alt="thumb"
                  loading="lazy"
                  onClick={() => setActiveImage(src)}
                  style={{
                    width: 64, height: 74, objectFit: 'cover', borderRadius: 6, cursor: 'pointer',
                    border: activeImage === src ? '2px solid var(--accent-blue)' : '1px solid var(--border-subtle)'
                  }}
                />
              ))}
            </div>
          )}

          <div style={{ marginTop: 16 }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--text-muted)', marginBottom: 8 }}>
              COLOUR SELECTION ({matrix.colours.length})
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {matrix.colours.map((col) => (
                <button
                  key={col}
                  className={`btn btn-sm ${selectedColour === col ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => {
                    setSelectedColour(col);
                    const firstInCol = skus.find((s) => s.colour === col);
                    if (firstInCol) setSelectedSku(firstInCol);
                    setActiveImage(resolveColourImage(col));
                  }}
                >
                  <ColourSwatch colour={col} size={11} />
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Intelligence & Active SKU Details */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="card card-pad">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.16em', color: 'var(--accent-blue)' }}>{style.brand}</span>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                {style.status && (
                  <span className={`badge ${style.status === 'Active' ? 'badge-success' : style.status === 'Draft' ? 'badge-neutral' : 'badge-danger'}`}>
                    {style.status}
                  </span>
                )}
                <span className={`badge ${style.verificationStatus === 'verified' ? 'badge-success' : 'badge-warning'}`}>
                  {style.verificationStatus === 'verified' ? <CheckCircle2 size={11} /> : <AlertTriangle size={11} />}
                  {style.verificationStatus === 'verified' ? 'Verified' : 'Needs Review'}
                </span>
              </div>
            </div>

            <h1 style={{ fontFamily: 'var(--font-editorial)', fontSize: 34, lineHeight: 1.1, marginTop: 8 }}>{style.styleName}</h1>
            <div className="mono" style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 6, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
              <span>
                Style Code: <strong>{style.styleCode}</strong> &nbsp;|&nbsp; Style ID: <strong>{activeStyleId}</strong>
              </span>
              {activeStyleId && (
                <a
                  href={`https://www.myntra.com/${encodeURIComponent(activeStyleId)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-sm btn-outline"
                  style={{ color: 'var(--accent-blue)', borderColor: 'var(--accent-blue)', display: 'inline-flex', alignItems: 'center', gap: 5, fontFamily: 'inherit', fontWeight: 600, textDecoration: 'none' }}
                >
                  <ExternalLink size={12} /> View on Myntra
                </a>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginTop: 18, padding: '14px 0', borderTop: '1px solid var(--border-subtle)', borderBottom: '1px solid var(--border-subtle)' }}>
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Article Type</div>
                <div style={{ fontWeight: 600, fontSize: 13.5 }}>{style.articleType}</div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Category</div>
                <div style={{ fontWeight: 600, fontSize: 13.5 }}>{style.category}</div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>MRP</div>
                <div style={{ fontWeight: 700, fontSize: 15 }}>
                  {selectedSku?.mrp ? `₹${selectedSku.mrp}` : style.mrpMax ? `₹${style.mrpMax}` : 'Unverified'}
                </div>
              </div>
            </div>

            <div style={{ marginTop: 12, fontSize: 12, color: 'var(--text-muted)', display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center' }}>
              <span>Catalogued: <strong>{style.cataloguedDate || '—'}</strong></span>
              <span>Sheet: <strong>{(style.allSheets && style.allSheets.length > 0) ? style.allSheets.join(' | ') : (style.sheet || '—')}</strong></span>
            </div>

            {otherColours.length > 0 && (
              <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border-subtle)' }}>
                <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--text-muted)', marginBottom: 8 }}>
                  OTHER COLOURS OF {style.styleCode} ({otherColours.length})
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {otherColours.map((oc) => (
                    <button
                      key={oc._id}
                      className="btn btn-sm btn-outline"
                      onClick={() => navigate(`/product/${oc._id}`)}
                      title={`${oc.styleName} (ID: ${oc.styleId})`}
                    >
                      <ColourSwatch colour={(oc.colours && oc.colours[0]) || oc.styleId} size={11} />
                      <span className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>({oc.styleId})</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Selected SKU Card + Barcode + Print Action */}
          {selectedSku && (
            <div className="card card-pad" style={{ borderColor: 'var(--accent-blue)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div>
                  <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'var(--accent-blue)', fontWeight: 700 }}>
                    Selected SKU
                  </div>
                  <div className="mono" style={{ fontSize: 18, fontWeight: 700 }}>{selectedSku.skuCode}</div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    className={`btn btn-sm ${selectedSkuIds.has(selectedSku._id) ? 'btn-primary' : 'btn-outline'}`}
                    onClick={() => toggleBulkQueueSku(selectedSku)}
                  >
                    {selectedSkuIds.has(selectedSku._id) ? 'Selected ✓' : 'Select'}
                  </button>
                  <button
                    className="btn btn-blue btn-sm"
                    onClick={() => navigate(`/label-studio?sku=${encodeURIComponent(selectedSku.skuCode)}&print=1`)}
                  >
                    <Printer size={14} /> Print
                  </button>
                </div>
              </div>

              {printMsg && (
                <div style={{ padding: '8px 10px', background: 'rgba(15, 118, 110, 0.1)', color: 'var(--status-success)', borderRadius: 6, fontSize: 12.5, marginBottom: 10 }}>
                  {printMsg}
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10, fontSize: 12.5, marginBottom: 14 }}>
                <div><span style={{ color: 'var(--text-muted)' }}>Seller SKU:</span> <span className="mono">{selectedSku.sellerSkuCode || '—'}</span></div>
                <div><span style={{ color: 'var(--text-muted)' }}>SKU ID:</span> <span className="mono">{selectedSku.skuId || '—'}</span></div>
                <div><span style={{ color: 'var(--text-muted)' }}>VAN:</span> <span className="mono">{selectedSku.van || '—'}</span></div>
                <div><span style={{ color: 'var(--text-muted)' }}>Colour / Size:</span> <strong>{selectedSku.colour} / {selectedSku.size}</strong></div>
              </div>

              <div style={{ background: '#FFFFFF', border: '1px solid var(--border-subtle)', borderRadius: 8, padding: 12, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <div style={{ width: 220, height: 64 }}>
                  <BarcodeCanvas value={selectedSku.barcodeValue || selectedSku.skuCode} type={selectedSku.barcodeType || 'CODE128'} width={220} height={64} />
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                  Format: {selectedSku.barcodeType || 'CODE128'}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* SKU Variation Matrix */}
      <div className="card card-pad" style={{ marginBottom: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div>
            <h2 style={{ fontSize: 18, fontWeight: 700 }}>SKU Variation Matrix — {style.styleCode}</h2>
            <p style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Click any SKU cell to inspect barcode details or print its label.</p>
          </div>
          <span className="badge badge-neutral">{skus.length} Total SKUs</span>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Colour \ Size</th>
                {matrix.sizes.map((sz) => <th key={sz}>{sz}</th>)}
              </tr>
            </thead>
            <tbody>
              {matrix.colours.map((col) => (
                <tr key={col}>
                  <td style={{ fontWeight: 600 }}><ColourSwatch colour={col} /></td>
                  {matrix.sizes.map((sz) => {
                    const cellSku = matrix.cells?.[col]?.[sz];
                    const isActive = selectedSku?._id === cellSku?._id;
                    return (
                      <td key={sz}>
                        {cellSku ? (
                          <button
                            onClick={() => {
                              setSelectedSku(cellSku);
                              setSelectedColour(col);
                              setActiveImage(cellSku.imageUrl || resolveColourImage(col));
                            }}
                            className={`btn btn-sm ${isActive ? 'btn-blue' : 'btn-outline'}`}
                            style={{ fontFamily: 'var(--font-mono)', fontSize: 11, padding: '5px 8px' }}
                          >
                            {cellSku.skuCode}
                          </button>
                        ) : (
                          <span style={{ color: '#C7C3BA', fontSize: 12 }}>—</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Sizes, Seller SKU Codes & SKU IDs */}
      <div className="card card-pad" style={{ marginBottom: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h3 style={{ fontSize: 16, fontWeight: 700 }}>All Sizes &amp; SKU Codes ({skus.length})</h3>
                  {selectedSkuIds.size > 0 && (
            <span className="badge badge-success" style={{ fontSize: 12 }}>
              {selectedSkuIds.size} in Bulk Print Batch
            </span>
          )}
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: 34 }}>
                  <input
                    type="checkbox"
                    checked={skus.length > 0 && skus.every((s) => selectedSkuIds.has(s._id))}
                    onChange={(e) => {
                      if (e.target.checked) {
                        addSkusToBulkQueue(skus);
                      } else {
                        const removeIds = new Set(skus.map((s) => s._id));
                        let queue = [];
                        try {
                          queue = JSON.parse(localStorage.getItem('bulkPrintQueue') || '[]');
                        } catch {
                          queue = [];
                        }
                        const nextQueue = queue.filter((q) => !removeIds.has(q._id));
                        localStorage.setItem('bulkPrintQueue', JSON.stringify(nextQueue));
                        setSelectedSkuIds(new Set(nextQueue.map((q) => q._id).filter(Boolean)));
                      }
                    }}
                  />
                </th>
                <th>Size</th>
                <th>Colour</th>
                <th>Seller SKU Code</th>
                <th>SKU ID</th>
                <th>SKU Code</th>
                <th>MRP</th>
              </tr>
            </thead>
            <tbody>
              {skus.map((sk) => {
                const checked = selectedSkuIds.has(sk._id);
                return (
                  <tr
                    key={sk._id}
                    style={{ cursor: 'pointer' }}
                    onClick={() => {
                      setSelectedSku(sk);
                      if (sk.colour) {
                        setSelectedColour(sk.colour);
                        setActiveImage(sk.imageUrl || resolveColourImage(sk.colour));
                      }
                    }}
                  >
                    <td onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleBulkQueueSku(sk)}
                      />
                    </td>
                    <td style={{ fontWeight: 700 }}>{sk.size}</td>
                    <td><ColourSwatch colour={sk.colour} size={11} /></td>
                    <td className="mono">{sk.sellerSkuCode || '—'}</td>
                    <td className="mono">{sk.skuId || '—'}</td>
                    <td className="mono">{sk.skuCode}</td>
                    <td className="mono">{sk.mrp > 0 ? `₹${sk.mrp}` : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Linked LSDX Templates */}
      <div className="card card-pad">
        <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 10 }}>Matched LSDX Label Templates ({templates.length})</h3>
        {templates.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No original .lsdx templates matched directly; default Label Studio template is available for printing.</div>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {templates.map((tpl) => (
              <div key={tpl._id} style={{ padding: '8px 12px', border: '1px solid var(--border-subtle)', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 10 }}>
                <div>
                  <div className="mono" style={{ fontSize: 12, fontWeight: 600 }}>{tpl.templateName}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{tpl.labelWidthMm}×{tpl.labelHeightMm}mm • {tpl.printerModel}</div>
                </div>
                <button
                  className="btn btn-sm btn-outline"
                  onClick={() => navigate(`/label-studio?templateId=${tpl._id}&sku=${encodeURIComponent(selectedSku?.skuCode || '')}`)}
                >
                  <ExternalLink size={12} /> Studio
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
