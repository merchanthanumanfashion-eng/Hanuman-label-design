require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const fs = require('fs');
const path = require('path');
const { connectDB, disconnectDB } = require('../config/db');
const ProductStyle = require('../models/ProductStyle');
const ProductImage = require('../models/ProductImage');
const Sku = require('../models/Sku');

const STYLE_CSV_CANDIDATES = [
  path.resolve(__dirname, '../../data/style_id_images_FULL.csv'),
  path.resolve(__dirname, '../data/STYLE ID CSV/style_id_images.csv')
];
const SKU_CSV_CANDIDATES = [
  path.resolve(__dirname, '../data/STYLE ID CSV/sku_style_images.csv'),
  path.resolve(__dirname, '../data/STYLE ID CSV/sku_style_images (1).csv')
];

/**
 * Parse RFC-4180 CSV text into an array of header-keyed objects.
 */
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
      obj[headers[c]] = values[c] !== undefined ? values[c] : '';
    }
    records.push(obj);
  }
  return records;
}

function isHttpsUrl(url) {
  return typeof url === 'string' && url.trim().startsWith('https://');
}

function resolveSkuCsvPath() {
  for (const p of SKU_CSV_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

async function main() {
  const skuCsvPath = process.argv[2] ? path.resolve(process.argv[2]) : resolveSkuCsvPath();
  if (!skuCsvPath || !fs.existsSync(skuCsvPath)) {
    console.error('SKU CSV file not found in:', SKU_CSV_CANDIDATES.join(' or '));
    process.exit(1);
  }

  // 1. Load style_id_images_FULL.csv (or fallback style_id_images.csv): styleId -> https:// image url
  const styleImageMap = new Map();
  const styleNoImageSet = new Set();
  let styleCsvSkipped = 0;
  const styleCsvPath = STYLE_CSV_CANDIDATES.find((p) => fs.existsSync(p));
  if (styleCsvPath) {
    const styleRows = parseCsv(fs.readFileSync(styleCsvPath, 'utf8'));
    for (const row of styleRows) {
      const sid = String(row['style id'] || '').trim();
      const hasImgFlag = String(row['has image'] || '').trim().toUpperCase();
      const url = String(row['image url'] || '').trim();
      if (!sid || hasImgFlag === 'NO' || !isHttpsUrl(url)) {
        if (sid && hasImgFlag === 'NO') styleNoImageSet.add(sid);
        styleCsvSkipped++;
        continue;
      }
      if (!styleImageMap.has(sid)) styleImageMap.set(sid, url);
    }
  }

  // 2. Load sku_style_images.csv (skuId / sellerSkuCode -> { styleId, imageUrl })
  const skuRows = parseCsv(fs.readFileSync(skuCsvPath, 'utf8'));
  const bySkuId = new Map();
  const bySellerSku = new Map();

  for (const row of skuRows) {
    const skuId = String(row['sku id'] || '').trim();
    const sellerSkuCode = String(row['seller sku code'] || '').trim();
    const styleId = String(row['style id'] || '').trim();
    let imageUrl = String(row['image url'] || '').trim();
    if (!isHttpsUrl(imageUrl)) {
      imageUrl = styleImageMap.get(styleId) || '';
    }
    if (!styleId && !isHttpsUrl(imageUrl)) continue;

    const entry = { styleId, imageUrl: isHttpsUrl(imageUrl) ? imageUrl : '' };
    if (skuId && !bySkuId.has(skuId)) bySkuId.set(skuId, entry);
    if (sellerSkuCode && !bySellerSku.has(sellerSkuCode)) bySellerSku.set(sellerSkuCode, entry);
  }

  await connectDB();

  // 3. Update every Sku in DB (match by skuId, fallback to sellerSkuCode)
  const allSkus = await Sku.find({}).select('_id styleRef skuId sellerSkuCode skuCode styleId colour imageUrl').lean();
  const skuBulkOps = [];
  const unmatchedSkus = [];
  const updatedSkuById = new Map();

  for (const sku of allSkus) {
    const kSkuId = String(sku.skuId || '').trim();
    const kSeller = String(sku.sellerSkuCode || '').trim();
    const match = (kSkuId && bySkuId.get(kSkuId)) || (kSeller && bySellerSku.get(kSeller)) || null;

    if (!match) {
      unmatchedSkus.push(sku.skuCode || kSeller || kSkuId || String(sku._id));
      continue;
    }

    const nextStyleId = match.styleId || sku.styleId || '';
    const nextImageUrl = match.imageUrl || (isHttpsUrl(sku.imageUrl) ? sku.imageUrl : '');
    updatedSkuById.set(String(sku._id), { styleId: nextStyleId, imageUrl: nextImageUrl });

    if (nextStyleId !== (sku.styleId || '') || nextImageUrl !== (sku.imageUrl || '')) {
      skuBulkOps.push({
        updateOne: {
          filter: { _id: sku._id },
          update: {
            $set: {
              ...(nextStyleId ? { styleId: nextStyleId } : {}),
              ...(nextImageUrl ? { imageUrl: nextImageUrl } : {})
            }
          }
        }
      });
    }
  }

  const BATCH_SIZE = 500;
  for (let i = 0; i < skuBulkOps.length; i += BATCH_SIZE) {
    await Sku.bulkWrite(skuBulkOps.slice(i, i + BATCH_SIZE), { ordered: false });
  }

  // Group SKUs by styleRef for ProductStyle colourImages build
  const skusByStyleRef = new Map();
  for (const sku of allSkus) {
    if (!sku.styleRef) continue;
    const key = String(sku.styleRef);
    if (!skusByStyleRef.has(key)) skusByStyleRef.set(key, []);
    const patch = updatedSkuById.get(String(sku._id));
    skusByStyleRef.get(key).push({
      ...sku,
      styleId: patch ? patch.styleId : sku.styleId,
      imageUrl: patch ? patch.imageUrl : sku.imageUrl
    });
  }

  // 4. Build colourImages + primaryImage for every ProductStyle, and sync ProductImage
  const allStyles = await ProductStyle.find({}).lean();
  const existingProductImages = await ProductImage.find({}).lean();
  const existingImgSet = new Set(
    existingProductImages.map((im) => `${im.styleId || ''}||${im.urlPath || ''}`)
  );
  const existingBrandCodeUrlSet = new Set(
    existingProductImages.map((im) => `${im.brand || ''}||${im.styleCode || ''}||${im.urlPath || ''}`)
  );

  const styleBulkOps = [];
  const productImageInserts = [];
  const seenInsertKeys = new Set();

  let totalColours = 0;
  let coloursWithImage = 0;
  const coloursWithoutImage = [];

  for (const st of allStyles) {
    const styleSkus = skusByStyleRef.get(String(st._id)) || [];
    const colourImages = {};
    const colourStyleIds = {};
    const colourSet = new Set((st.colours || []).filter(Boolean));

    for (const sk of styleSkus) {
      const col = String(sk.colour || '').trim();
      if (!col) continue;
      colourSet.add(col);
      if (!colourImages[col] && isHttpsUrl(sk.imageUrl)) {
        colourImages[col] = sk.imageUrl;
        colourStyleIds[col] = sk.styleId || st.styleId || '';
      }
    }

    const orderedColours = Array.from(colourSet);
    for (const col of orderedColours) {
      totalColours++;
      if (colourImages[col]) {
        coloursWithImage++;
      } else {
        coloursWithoutImage.push(`${st.brand} | ${st.styleCode} | ${col}`);
      }
    }

    // Main image = first colour that has an image (rows with has image = NO keep empty placeholder)
    let primaryImage = '';
    if (!styleNoImageSet.has(String(st.styleId || '').trim())) {
      for (const col of orderedColours) {
        if (colourImages[col]) {
          primaryImage = colourImages[col];
          break;
        }
      }
      if (!primaryImage) {
        primaryImage = styleImageMap.get(String(st.styleId || '').trim()) || st.primaryImage || '';
      }
    }

    const allUrls = Array.from(
      new Set([
        ...(primaryImage ? [primaryImage] : []),
        ...Object.values(colourImages),
        ...(st.images || [])
      ].filter(isHttpsUrl))
    );

    styleBulkOps.push({
      updateOne: {
        filter: { _id: st._id },
        update: {
          $set: {
            colourImages,
            primaryImage,
            images: allUrls
          }
        }
      }
    });

    // Ensure matching ProductImage records exist per colour/styleId (no duplicates)
    for (const col of orderedColours) {
      const url = colourImages[col];
      if (!url) continue;
      const sid = colourStyleIds[col] || st.styleId || '';
      const key1 = `${sid}||${url}`;
      const key2 = `${st.brand || ''}||${st.styleCode || ''}||${url}`;
      if (existingImgSet.has(key1) || existingBrandCodeUrlSet.has(key2) || seenInsertKeys.has(key1)) {
        continue;
      }
      seenInsertKeys.add(key1);
      const fname = path.basename(url.split('?')[0]) || `${sid || st.styleCode}.jpg`;
      productImageInserts.push({
        filename: fname,
        originalFilename: fname,
        urlPath: url,
        thumbnailUrl: url,
        isPrimary: url === primaryImage,
        brand: st.brand,
        styleId: sid,
        styleCode: st.styleCode,
        colour: col.toUpperCase(),
        imageSource: 'csv_import',
        verificationStatus: 'verified'
      });
    }
  }

  for (let i = 0; i < styleBulkOps.length; i += BATCH_SIZE) {
    await ProductStyle.bulkWrite(styleBulkOps.slice(i, i + BATCH_SIZE), { ordered: false });
  }
  if (productImageInserts.length > 0) {
    await ProductImage.insertMany(productImageInserts, { ordered: false });
  }

  console.log('\n=== Per-Colour Image Import Report ===');
  console.log(`SKU CSV file:         "${skuCsvPath}" (${skuRows.length} rows)`);
  console.log(`Style CSV skipped:    ${styleCsvSkipped} (empty/non-https image url)`);
  console.log(`Total products:       ${allStyles.length}`);
  console.log(`Total SKUs:           ${allSkus.length}`);
  console.log(`SKUs matched:         ${allSkus.length - unmatchedSkus.length} (${skuBulkOps.length} modified)`);
  console.log(`SKUs not matched:     ${unmatchedSkus.length}`);
  if (unmatchedSkus.length > 0) {
    console.log('Unmatched SKUs:', unmatchedSkus.slice(0, 50).join(', ') + (unmatchedSkus.length > 50 ? ` ... (+${unmatchedSkus.length - 50} more)` : ''));
  }
  console.log(`Total colours:        ${totalColours}`);
  console.log(`Colours WITH image:   ${coloursWithImage}`);
  console.log(`Colours WITHOUT image:${coloursWithoutImage.length}`);
  if (coloursWithoutImage.length > 0) {
    console.log('Colours without image:');
    for (const c of coloursWithoutImage) {
      console.log(`  - ${c}`);
    }
  }
  console.log(`ProductImage added:   ${productImageInserts.length} (existing preserved: ${existingProductImages.length})`);

  await disconnectDB();
}

main().catch((err) => {
  console.error('Import failed:', err);
  process.exit(1);
});
