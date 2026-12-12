const fs = require('fs');
const path = require('path');

const backendDir = path.resolve(__dirname, '../backend');
require(path.join(backendDir, 'node_modules/dotenv')).config({
  path: path.join(backendDir, '.env')
});
const { connectDB, disconnectDB } = require(path.join(backendDir, 'config/db'));
const ProductStyle = require(path.join(backendDir, 'models/ProductStyle'));
const Sku = require(path.join(backendDir, 'models/Sku'));
const Brand = require(path.join(backendDir, 'models/Brand'));
const LabelTemplate = require(path.join(backendDir, 'models/LabelTemplate'));
const ListingSyncItem = require(path.join(backendDir, 'models/ListingSyncItem'));

const FULL_CSV = path.resolve(__dirname, '../data/style_id_images_FULL.csv');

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

function splitList(str, sep = ',') {
  return String(str || '')
    .split(sep)
    .map((s) => s.trim())
    .filter(Boolean);
}

function normalizeBrand(raw) {
  const upper = String(raw || '').trim().toUpperCase().replace(/\s+/g, ' ');
  if (upper === 'ROUGH&READY' || upper === 'ROUGH & READY') return 'ROUGH & READY';
  return upper;
}

async function main() {
  if (!fs.existsSync(FULL_CSV)) {
    console.error('Missing CSV:', FULL_CSV);
    process.exit(1);
  }

  const csvRows = parseCsv(fs.readFileSync(FULL_CSV, 'utf8'));
  await connectDB();

  // Drop old unique index on { brand, styleCode } if present
  try {
    const indexes = await ProductStyle.collection.indexes();
    for (const idx of indexes) {
      if (idx.name === 'brand_1_styleCode_1' && idx.unique) {
        await ProductStyle.collection.dropIndex('brand_1_styleCode_1');
        console.log('[Rebuild] Dropped old unique index brand_1_styleCode_1');
      }
    }
  } catch (err) {
    console.warn('[Rebuild] Index check warning:', err.message);
  }

  const [existingStyles, skus, brands, templates] = await Promise.all([
    ProductStyle.find({}).lean(),
    Sku.find({}).select('_id styleId styleCode brand colour size mrp sellerSkuCode skuId imageUrl').lean(),
    Brand.find({}).select('_id name').lean(),
    LabelTemplate.aggregate([
      { $group: { _id: { brand: '$brand', styleCode: '$styleCode' }, count: { $sum: 1 } } }
    ])
  ]);

  const brandRefMap = new Map(brands.map((b) => [b.name, b._id]));
  const tplCountMap = new Map(templates.map((t) => [`${t._id.brand}::${t._id.styleCode}`, t.count]));

  const existingByStyleCode = new Map();
  for (const es of existingStyles) {
    const k = `${es.brand}::${es.styleCode}`;
    if (!existingByStyleCode.has(k)) existingByStyleCode.set(k, es);
  }

  const skusByStyleId = new Map();
  for (const sk of skus) {
    const sid = String(sk.styleId || '').trim();
    if (!sid) continue;
    if (!skusByStyleId.has(sid)) skusByStyleId.set(sid, []);
    skusByStyleId.get(sid).push(sk);
  }

  const csvStyleIds = new Set();
  const styleOps = [];
  const syncOps = [];

  for (const row of csvRows) {
    const styleId = String(row['style id'] || '').trim();
    if (!styleId) continue;
    csvStyleIds.add(styleId);

    const brand = normalizeBrand(row['brand']);
    const articleType = String(row['article type'] || '').trim() || 'Unclassified';
    const styleName = String(row['style name'] || '').replace(/\s{2,}/g, ' ').trim() || `${brand} ${articleType}`;
    const sheet = String(row['sheet'] || '').trim();
    const allSheets = splitList(row['all sheets'] || sheet, '|');
    const status = String(row['style status'] || 'Active').trim() || 'Active';
    const hasImage = String(row['has image'] || '').trim().toUpperCase() === 'YES';
    const imageUrl = hasImage ? String(row['image url'] || '').trim() : '';
    const myntraPage = String(row['myntra page'] || '').trim();
    const cataloguedDate = String(row['catalogued date'] || '').trim();

    const matchedSkus = skusByStyleId.get(styleId) || [];
    const styleCode =
      (matchedSkus[0]?.styleCode || '').trim() ||
      styleId;

    const prevMeta = existingByStyleCode.get(`${brand}::${styleCode}`) || {};
    const category = prevMeta.category || articleType || 'Unclassified';
    const subcategory = prevMeta.subcategory || '';

    const coloursSet = new Set();
    const sizesSet = new Set(splitList(row['sizes'], ','));
    const mrps = [];
    const sellerSkuSet = new Set(splitList(row['seller sku codes'], ','));
    const skuIdSet = new Set(splitList(row['sku ids'], ','));
    const colourImages = {};

    for (const sk of matchedSkus) {
      if (sk.colour) coloursSet.add(sk.colour);
      if (sk.size) sizesSet.add(sk.size);
      if (Number(sk.mrp) > 0) mrps.push(Number(sk.mrp));
      if (sk.sellerSkuCode) sellerSkuSet.add(sk.sellerSkuCode);
      if (sk.skuId) skuIdSet.add(sk.skuId);
      if (sk.colour && (sk.imageUrl || imageUrl)) {
        colourImages[sk.colour] = sk.imageUrl || imageUrl;
      }
    }

    const csvMrp = Number(row['mrp']);
    if (Number.isFinite(csvMrp) && csvMrp > 0) mrps.push(csvMrp);

    const mrpMin = mrps.length > 0 ? Math.min(...mrps) : 0;
    const mrpMax = mrps.length > 0 ? Math.max(...mrps) : 0;
    const labelTemplateCount = tplCountMap.get(`${brand}::${styleCode}`) || 0;

    styleOps.push({
      updateOne: {
        filter: { styleId },
        update: {
          $set: {
            styleId,
            styleCode,
            styleName,
            brand,
            brandRef: brandRefMap.get(brand) || prevMeta.brandRef,
            articleType,
            category,
            subcategory,
            primaryImage: imageUrl,
            cloudinaryUrl: prevMeta.cloudinaryUrl || '',
            cloudinaryPublicId: prevMeta.cloudinaryPublicId || '',
            images: imageUrl ? [imageUrl] : [],
            colourImages,
            hasImage,
            myntraPage,
            sheet,
            allSheets,
            status,
            sourceFolder: prevMeta.sourceFolder || '',
            sourceFiles: prevMeta.sourceFiles || [],
            sourceType: prevMeta.sourceType || 'excel',
            verificationStatus: prevMeta.verificationStatus || 'verified',
            verificationNotes: prevMeta.verificationNotes || [],
            colours: Array.from(coloursSet),
            sizes: Array.from(sizesSet),
            sellerSkuCodes: Array.from(sellerSkuSet),
            skuIds: Array.from(skuIdSet),
            mrpMin,
            mrpMax,
            skuCount: matchedSkus.length,
            labelTemplateCount,
            cataloguedDate
          }
        },
        upsert: true
      }
    });

    syncOps.push({
      updateMany: {
        filter: { styleId },
        update: {
          $set: {
            sheet,
            allSheets
          }
        }
      }
    });
  }

  // Remove any legacy ProductStyle docs whose styleId is not in the 1540 CSV, plus any duplicate styleId docs
  const delRes = await ProductStyle.deleteMany({ styleId: { $nin: Array.from(csvStyleIds) } });
  if (delRes.deletedCount > 0) {
    console.log(`[Rebuild] Removed ${delRes.deletedCount} stale ProductStyle doc(s) not in CSV`);
  }

  const seenStyleIds = new Set();
  const dupObjectIds = [];
  for (const es of await ProductStyle.find({}).select('_id styleId').lean()) {
    const sid = String(es.styleId || '').trim();
    if (!sid || seenStyleIds.has(sid)) {
      dupObjectIds.push(es._id);
    } else {
      seenStyleIds.add(sid);
    }
  }
  if (dupObjectIds.length > 0) {
    await ProductStyle.deleteMany({ _id: { $in: dupObjectIds } });
    console.log(`[Rebuild] Removed ${dupObjectIds.length} duplicate styleId doc(s)`);
  }

  const BATCH_SIZE = 500;
  for (let i = 0; i < styleOps.length; i += BATCH_SIZE) {
    await ProductStyle.bulkWrite(styleOps.slice(i, i + BATCH_SIZE), { ordered: false });
  }
  for (let i = 0; i < syncOps.length; i += BATCH_SIZE) {
    await ListingSyncItem.bulkWrite(syncOps.slice(i, i + BATCH_SIZE), { ordered: false });
  }

  // Sync indexes (creates unique index on styleId)
  await ProductStyle.syncIndexes();

  // Re-link every Sku.styleRef to the matching ProductStyle._id by styleId
  const rebuiltStyles = await ProductStyle.find({}).select('_id styleId').lean();
  const idByStyleId = new Map(rebuiltStyles.map((s) => [String(s.styleId).trim(), s._id]));

  const skuRefOps = [];
  for (const sk of skus) {
    const sid = String(sk.styleId || '').trim();
    const targetRef = idByStyleId.get(sid);
    if (targetRef) {
      skuRefOps.push({
        updateOne: {
          filter: { _id: sk._id },
          update: { $set: { styleRef: targetRef } }
        }
      });
    }
  }
  for (let i = 0; i < skuRefOps.length; i += BATCH_SIZE) {
    await Sku.bulkWrite(skuRefOps.slice(i, i + BATCH_SIZE), { ordered: false });
  }

  console.log(`[Rebuild] ProductStyle count: ${rebuiltStyles.length}`);
  console.log(`[Rebuild] Sku styleRef linked: ${skuRefOps.length} / ${skus.length}`);
  await disconnectDB();
}

main().catch((err) => {
  console.error('[Rebuild] Failed:', err);
  process.exit(1);
});
