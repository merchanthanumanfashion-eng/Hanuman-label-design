const fs = require('fs');
const path = require('path');

const backendDir = path.resolve(__dirname, '../backend');
require(path.join(backendDir, 'node_modules/dotenv')).config({
  path: path.join(backendDir, '.env')
});
const { connectDB, disconnectDB } = require(path.join(backendDir, 'config/db'));
const Sku = require(path.join(backendDir, 'models/Sku'));
const ProductStyle = require(path.join(backendDir, 'models/ProductStyle'));

const SOURCE_CSV = path.resolve(backendDir, 'data/STYLE ID CSV/style_id_images.csv');
const OUT_DIR = path.resolve(__dirname, '../data');
const OUT_CSV = path.join(OUT_DIR, 'style_id_images_FULL.csv');

const SHARED_MODA_IDS = new Set(['33080922', '33080926', '33080928']);
const DRAFT_IDS = new Set([
  '41415976', '41415977', '41415978', '41415979', '41415980',
  '41415981', '41415982', '41415983', '41415984', '41415985', '41415986'
]);
const REJECT_IDS = new Set([
  '41510187', '41510188', '45908648', '47629243', '48570885'
]);

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  if (rows.length === 0) return [];
  const headers = rows[0].map((h) => h.replace(/^\uFEFF/, '').trim().toLowerCase());
  const records = [];
  for (let r = 1; r < rows.length; r++) {
    const values = rows[r];
    if (values.length === 1 && values[0].trim() === '') continue;
    const obj = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = values[c] !== undefined ? String(values[c]).trim() : '';
    }
    records.push(obj);
  }
  return records;
}

function csvEscape(val) {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

const SIZE_ORDER = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', '3XL', '26', '28', '30', '32', '34', '36', '38', '40', '42', '44', 'FREE'];
function sortSizes(arr) {
  return [...arr].sort((a, b) => {
    const ia = SIZE_ORDER.indexOf(a.toUpperCase());
    const ib = SIZE_ORDER.indexOf(b.toUpperCase());
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  });
}

async function main() {
  if (!fs.existsSync(SOURCE_CSV)) {
    console.error('Source CSV not found:', SOURCE_CSV);
    process.exit(1);
  }

  const sourceRows = parseCsv(fs.readFileSync(SOURCE_CSV, 'utf8'));

  await connectDB();

  const [skus, existingStyles] = await Promise.all([
    Sku.find({}).select('styleId styleRef mrp size sellerSkuCode skuId').lean(),
    ProductStyle.find({}).select('_id cataloguedDate').lean()
  ]);

  const catDateByStyleRef = new Map(
    existingStyles.map((s) => [String(s._id), s.cataloguedDate || ''])
  );

  const skusByStyleId = new Map();
  for (const sk of skus) {
    const sid = String(sk.styleId || '').trim();
    if (!sid) continue;
    if (!skusByStyleId.has(sid)) skusByStyleId.set(sid, []);
    skusByStyleId.get(sid).push(sk);
  }

  if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR, { recursive: true });

  const headers = [
    'style id',
    'brand',
    'style name',
    'article type',
    'sheet',
    'all sheets',
    'style status',
    'mrp',
    'sizes',
    'size count',
    'seller sku codes',
    'sku ids',
    'catalogued date',
    'has image',
    'image url',
    'myntra page'
  ];

  const lines = [headers.join(',')];
  const uniqueIds = new Set();
  let noImageCount = 0;
  let starFashionCount = 0;

  for (const r of sourceRows) {
    const styleId = String(r['style id'] || '').trim();
    if (!styleId) continue;
    uniqueIds.add(styleId);

    const brand = String(r['brand'] || '').trim();
    const articleType = String(r['article type'] || '').trim();
    let styleName = String(r['style name'] || '').replace(/\s{2,}/g, ' ').trim();
    if (!styleName) {
      styleName = `${brand} ${articleType}`.replace(/\s{2,}/g, ' ').trim();
    }

    const sheet = String(r['sheet'] || '').trim();
    const allSheets = SHARED_MODA_IDS.has(styleId)
      ? 'HANUMAN FASHION ALL LISTINGS | STAR FASHION ALL LISTINGS'
      : sheet;

    if (allSheets.includes('STAR FASHION ALL LISTINGS')) starFashionCount++;

    let styleStatus = 'Active';
    if (DRAFT_IDS.has(styleId)) styleStatus = 'Draft';
    else if (REJECT_IDS.has(styleId)) styleStatus = 'Marketplace - Rejects';

    const imageUrl = String(r['image url'] || '').trim();
    const hasImage = imageUrl ? 'YES' : 'NO';
    if (hasImage === 'NO') noImageCount++;

    const myntraPage = String(r['myntra page'] || '').trim();

    const matchedSkus = skusByStyleId.get(styleId) || [];
    const mrps = matchedSkus.map((s) => Number(s.mrp)).filter((n) => Number.isFinite(n) && n > 0);
    const mrp = mrps.length > 0 ? Math.max(...mrps) : '';

    const sizeSet = new Set();
    const sellerSkuCodes = [];
    const skuIds = [];
    let cataloguedDate = '';

    for (const sk of matchedSkus) {
      if (sk.size) sizeSet.add(String(sk.size).trim());
      if (sk.sellerSkuCode) sellerSkuCodes.push(String(sk.sellerSkuCode).trim());
      if (sk.skuId) skuIds.push(String(sk.skuId).trim());
      if (!cataloguedDate && sk.styleRef) {
        cataloguedDate = catDateByStyleRef.get(String(sk.styleRef)) || '';
      }
    }

    const sortedSizes = sortSizes(Array.from(sizeSet));
    const sizesStr = sortedSizes.join(', ');
    const sizeCount = sortedSizes.length;
    const sellerSkuCodesStr = Array.from(new Set(sellerSkuCodes)).join(', ');
    const skuIdsStr = Array.from(new Set(skuIds)).join(', ');

    lines.push([
      csvEscape(styleId),
      csvEscape(brand),
      csvEscape(styleName),
      csvEscape(articleType),
      csvEscape(sheet),
      csvEscape(allSheets),
      csvEscape(styleStatus),
      csvEscape(mrp),
      csvEscape(sizesStr),
      csvEscape(sizeCount),
      csvEscape(sellerSkuCodesStr),
      csvEscape(skuIdsStr),
      csvEscape(cataloguedDate),
      csvEscape(hasImage),
      csvEscape(imageUrl),
      csvEscape(myntraPage)
    ].join(','));
  }

  fs.writeFileSync(OUT_CSV, lines.join('\n'), 'utf8');

  console.log('=== Build Full CSV Summary ===');
  console.log('Output:', OUT_CSV);
  console.log('Rows written:', lines.length - 1);
  console.log('Unique style IDs:', uniqueIds.size);
  console.log('has image = NO:', noImageCount);
  console.log('STAR FASHION in all sheets:', starFashionCount);

  await disconnectDB();
}

main().catch((err) => {
  console.error('build-full-csv failed:', err);
  process.exit(1);
});
