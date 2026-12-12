const fs = require('fs');
const path = require('path');

// Load backend dependencies & env
const backendDir = path.resolve(__dirname, '../backend');
require(path.join(backendDir, 'node_modules/dotenv')).config({
  path: path.join(backendDir, '.env')
});
const { connectDB, disconnectDB } = require(path.join(backendDir, 'config/db'));
const ProductStyle = require(path.join(backendDir, 'models/ProductStyle'));
const Sku = require(path.join(backendDir, 'models/Sku'));
const ListingSyncItem = require(path.join(backendDir, 'models/ListingSyncItem'));

const CSV_CANDIDATES = [
  path.resolve(__dirname, '../data/style_id_images_FULL.csv'),
  path.resolve(__dirname, '../backend/data/STYLE ID CSV/style_id_images_FULL.csv'),
  path.resolve(__dirname, '../backend/data/STYLE ID CSV/style_id_images.csv')
];

const EXPECTED_SHEET_COUNTS = {
  'HANUMAN FASHION ALL LISTINGS': 1268,
  'CR CREATION ALL LISTINGS': 152,
  'STAR FASHION ALL LISTINGS': 61,
  'MARUTHI FASHION LISTINGS': 62
};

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

async function main() {
  const csvPath = CSV_CANDIDATES.find((p) => fs.existsSync(p));
  if (!csvPath) {
    console.error('No source CSV found. Checked:', CSV_CANDIDATES);
    process.exit(1);
  }

  const csvRows = parseCsv(fs.readFileSync(csvPath, 'utf8'));
  const csvById = new Map();
  const csvSheetCounts = {};

  for (const r of csvRows) {
    const sid = String(r['style id'] || '').trim();
    if (!sid) continue;
    csvById.set(sid, r);

    const allSheetsRaw = r['all sheets'] || r['sheet'] || '';
    const sheets = allSheetsRaw
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const sh of sheets) {
      csvSheetCounts[sh] = (csvSheetCounts[sh] || 0) + 1;
    }
  }

  await connectDB();

  const [productStyles, skus, syncItems] = await Promise.all([
    ProductStyle.find({}).select('styleId styleCode brand status primaryImage colourImages allSheets sheet').lean(),
    Sku.find({}).select('styleId styleCode brand colour').lean(),
    ListingSyncItem.find({}).select('styleId brand sheetName allSheets').lean()
  ]);

  // 1. ProductStyle (what ProductCataloguePage actually displays)
  const siteProductStyleIdCounts = new Map();
  const siteStyleSheetCounts = {};
  for (const ps of productStyles) {
    const sid = String(ps.styleId || '').trim();
    if (sid) {
      siteProductStyleIdCounts.set(sid, (siteProductStyleIdCounts.get(sid) || 0) + 1);
    }
    const sheets = Array.isArray(ps.allSheets) && ps.allSheets.length > 0 ? ps.allSheets : (ps.sheet ? [ps.sheet] : []);
    for (const sh of sheets) {
      const clean = String(sh || '').trim();
      if (clean) siteStyleSheetCounts[clean] = (siteStyleSheetCounts[clean] || 0) + 1;
    }
  }

  // 2. Sku.styleId (all per-colour style IDs in DB)
  const siteSkuStyleIdCounts = new Map();
  for (const sk of skus) {
    const sid = String(sk.styleId || '').trim();
    if (!sid) continue;
    siteSkuStyleIdCounts.set(sid, (siteSkuStyleIdCounts.get(sid) || 0) + 1);
  }

  // 3. ListingSyncItem (sheet-level sync records)
  const syncById = new Map();
  const siteSheetCounts = {};
  for (const item of syncItems) {
    const sid = String(item.styleId || '').trim();
    if (sid) syncById.set(sid, item);
    const sh = String(item.sheetName || '').trim();
    if (sh) siteSheetCounts[sh] = (siteSheetCounts[sh] || 0) + 1;
  }

  const missingOnProductStyle = [];
  const missingOnSku = [];
  for (const [sid, row] of csvById.entries()) {
    if (!siteProductStyleIdCounts.has(sid)) {
      missingOnProductStyle.push({
        styleId: sid,
        brand: row['brand'] || '',
        sheet: row['all sheets'] || row['sheet'] || '',
        styleName: row['style name'] || ''
      });
    }
    if (!siteSkuStyleIdCounts.has(sid)) {
      missingOnSku.push({
        styleId: sid,
        brand: row['brand'] || '',
        sheet: row['all sheets'] || row['sheet'] || '',
        styleName: row['style name'] || ''
      });
    }
  }

  const extraOnProductStyle = [];
  for (const sid of siteProductStyleIdCounts.keys()) {
    if (!csvById.has(sid)) extraOnProductStyle.push(sid);
  }

  const extraOnSku = [];
  for (const sid of siteSkuStyleIdCounts.keys()) {
    if (!csvById.has(sid)) extraOnSku.push(sid);
  }

  const duplicatesOnProductStyle = [];
  for (const [sid, cnt] of siteProductStyleIdCounts.entries()) {
    if (cnt > 1) duplicatesOnProductStyle.push({ styleId: sid, count: cnt });
  }

  // Write reports/missing-styles-report.csv
  const reportsDir = path.resolve(__dirname, '../reports');
  if (!fs.existsSync(reportsDir)) fs.mkdirSync(reportsDir, { recursive: true });
  const reportPath = path.join(reportsDir, 'missing-styles-report.csv');

  const reportLines = [
    ['status', 'style_id', 'brand', 'sheet', 'style_name', 'in_product_style', 'in_sku'].join(',')
  ];

  for (const [sid, row] of csvById.entries()) {
    const inPS = siteProductStyleIdCounts.has(sid);
    const inSku = siteSkuStyleIdCounts.has(sid);
    const status = inPS ? 'PRESENT_ON_CATALOGUE' : inSku ? 'HIDDEN_IN_SKU_ONLY' : 'MISSING_COMPLETELY';
    reportLines.push([
      status,
      csvEscape(sid),
      csvEscape(row['brand'] || ''),
      csvEscape(row['all sheets'] || row['sheet'] || ''),
      csvEscape(row['style name'] || ''),
      inPS ? 'YES' : 'NO',
      inSku ? 'YES' : 'NO'
    ].join(','));
  }

  for (const sid of extraOnSku) {
    reportLines.push([
      'EXTRA_ON_SITE',
      csvEscape(sid),
      '',
      '',
      '',
      siteProductStyleIdCounts.has(sid) ? 'YES' : 'NO',
      'YES'
    ].join(','));
  }

  fs.writeFileSync(reportPath, reportLines.join('\n'), 'utf8');

  console.log('\n=== Check Missing Styles Report ===');
  console.log(`CSV used:                      "${csvPath}"`);
  console.log(`Total rows in CSV:             ${csvRows.length} (unique style IDs: ${csvById.size})`);
  console.log(`ProductStyle docs on site:     ${productStyles.length} (unique styleIds: ${siteProductStyleIdCounts.size})`);
  console.log(`Sku unique styleIds on site:   ${siteSkuStyleIdCounts.size} (across ${skus.length} SKUs)`);
  console.log(`ListingSyncItem docs on site:  ${syncItems.length}`);
  console.log(`MISSING on ProductStyle (UI):  ${missingOnProductStyle.length}`);
  console.log(`MISSING on Sku (completely):   ${missingOnSku.length}`);
  console.log(`EXTRA on ProductStyle:         ${extraOnProductStyle.length}`);
  console.log(`EXTRA on Sku:                  ${extraOnSku.length}`);
  console.log(`DUPLICATES on ProductStyle:    ${duplicatesOnProductStyle.length}`);

  console.log('\n=== Sheet / Company Counts ===');
  console.log('Sheet | Expected | In CSV | On Site (ProductStyle.allSheets)');
  for (const [sh, expected] of Object.entries(EXPECTED_SHEET_COUNTS)) {
    console.log(`${sh} | ${expected} | ${csvSheetCounts[sh] || 0} | ${siteStyleSheetCounts[sh] || 0}`);
  }

  if (missingOnSku.length > 0) {
    console.log('\n=== Missing Completely (not in ProductStyle or Sku) ===');
    for (const m of missingOnSku.slice(0, 30)) {
      console.log(`- ${m.styleId} | ${m.brand} | ${m.sheet} | ${m.styleName}`);
    }
    if (missingOnSku.length > 30) {
      console.log(`... and ${missingOnSku.length - 30} more (see ${reportPath})`);
    }
  }

  if (missingOnProductStyle.length > 0) {
    console.log(`\n=== Sample Missing from ProductStyle (Catalogue cards) [first 20 of ${missingOnProductStyle.length}] ===`);
    for (const m of missingOnProductStyle.slice(0, 20)) {
      console.log(`- ${m.styleId} | ${m.brand} | ${m.sheet}`);
    }
  }

  console.log(`\nReport saved to: "${reportPath}"`);
  await disconnectDB();
}

main().catch((err) => {
  console.error('Check failed:', err);
  process.exit(1);
});
