const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const JSZip = require('jszip');
const XLSX = require('xlsx');
const sharp = require('sharp');
const mongoose = require('mongoose');
const { v2: cloudinary } = require('cloudinary');

const Brand = require('../models/Brand');
const ProductStyle = require('../models/ProductStyle');
const Sku = require('../models/Sku');
const LabelTemplate = require('../models/LabelTemplate');
const ProductImage = require('../models/ProductImage');
const ImportJob = require('../models/ImportJob');
const PrinterConfig = require('../models/PrinterConfig');
const ListingSyncItem = require('../models/ListingSyncItem');
const { parseLsdxXml } = require('./lsdxParser');
const {
  parseMyntraListingWorkbook,
  isMyntraConfigured,
  syncSingleListingItem
} = require('./myntraImageSyncService');

const BRAND_ACCENTS = {
  'ROADSTER': '#2563EB',
  'MAST & HARBOUR': '#0F766E',
  'RESLAG': '#D97706',
  'CAZZBA': '#7C3AED',
  'CARBONN CLOTH': '#1F2937',
  'MARUTHI FASHION': '#BE123C',
  'SZTORI': '#4338CA',
  'MODA RAPIDO': '#0369A1',
  'ROUGH & READY': '#92400E',
  'INVICTUS': '#059669',
  'HERE&NOW': '#E11D48'
};

const KNOWN_BRANDS = Object.keys(BRAND_ACCENTS);

function normalizeBrandName(raw, pathHint = '') {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'ROUGH&READY') return 'ROUGH & READY';
  for (const b of KNOWN_BRANDS) {
    if (s === b || s.includes(b) || b.includes(s && s.length > 3 ? s : '___')) {
      return b;
    }
  }
  if (s === 'RESLAG') return 'RESLAG';
  if (s === 'ROADSTER') return 'ROADSTER';
  if (pathHint) {
    const upperHint = pathHint.toUpperCase();
    for (const b of KNOWN_BRANDS) {
      if (upperHint.includes(b)) return b;
    }
  }
  return s || 'UNCLASSIFIED';
}

function slugify(str) {
  return String(str || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function inferCategoryAndSubcategory(articleTypeRaw, styleName = '', pathStr = '') {
  const art = String(articleTypeRaw || '').trim();
  const upperArt = art.toUpperCase();
  const upperCombined = `${art} ${styleName} ${pathStr}`.toUpperCase();

  let category = 'Other';
  let subcategory = '';

  if (upperArt.includes('SHIRT') || upperCombined.includes('SHIRT')) {
    category = 'Shirts';
    if (upperCombined.includes('DENIM')) subcategory = 'Denim Shirts';
    else if (upperCombined.includes('OXFORD')) subcategory = 'Oxford Shirts';
    else if (upperCombined.includes('CHECK')) subcategory = 'Checked Shirts';
    else if (upperCombined.includes('STRIPE')) subcategory = 'Striped Shirts';
    else if (upperCombined.includes('PRINT')) subcategory = 'Printed Shirts';
    else subcategory = 'Casual Shirts';
  } else if (upperArt.includes('SHORT') || upperCombined.includes('SHORT') || upperCombined.includes('SORT')) {
    category = 'Shorts';
    if (upperCombined.includes('CARGO') || upperCombined.includes('CRG')) subcategory = 'Cargo Shorts';
    else if (upperCombined.includes('LINEN') || upperCombined.includes('LEN')) subcategory = 'Linen Shorts';
    else subcategory = 'Casual Shorts';
  } else if (upperCombined.includes('JOGG')) {
    category = 'Joggers';
    subcategory = 'Cotton Joggers';
  } else if (upperArt.includes('TROUSER') || upperCombined.includes('TROUSER') || upperCombined.includes('TRSR') || upperCombined.includes('TRS') || upperCombined.includes('CRG')) {
    if (upperCombined.includes('CARGO') || upperCombined.includes('CRG')) {
      category = 'Cargo Trousers';
      subcategory = 'Mid-Rise Cargos';
    } else {
      category = 'Trousers';
      if (upperCombined.includes('RELAX')) subcategory = 'Relaxed Trousers';
      else if (upperCombined.includes('REGULAR')) subcategory = 'Regular Trousers';
      else if (upperCombined.includes('ZIP') || upperCombined.includes('ZP')) subcategory = 'Zip Pocket Trousers';
      else subcategory = 'Casual Trousers';
    }
  } else if (art) {
    category = art.charAt(0).toUpperCase() + art.slice(1).toLowerCase();
  }

  return { category, subcategory, articleType: art || category };
}

function parseStyleAndColourFromCode(sellerSkuCode, sizeHint = '') {
  const clean = String(sellerSkuCode || '').trim();
  if (!clean) return { styleCode: '', colour: 'UNSPECIFIED', size: sizeHint || 'FREE' };

  const parts = clean.split('-').filter(Boolean);
  let size = sizeHint ? String(sizeHint).trim().toUpperCase() : '';
  const sizeRegex = /^(26|28|30|32|34|36|38|40|42|44|XS|S|M|L|XL|XXL|2XL|3XL|FREE)$/i;

  if (parts.length >= 2 && sizeRegex.test(parts[parts.length - 1])) {
    if (!size) size = parts[parts.length - 1].toUpperCase();
    parts.pop();
  }

  let colour = 'UNSPECIFIED';
  if (parts.length >= 2) {
    colour = parts[parts.length - 1].toUpperCase();
    parts.pop();
  }

  const styleCode = parts.join('-').toUpperCase() || clean.toUpperCase();
  return { styleCode, colour, size: size || 'FREE' };
}

function normalizeColourToken(raw) {
  const s = String(raw || '').trim().toUpperCase();
  if (!s) return '';
  const map = {
    BLACK: 'BLK',
    BROWN: 'BRWN',
    CREAM: 'CRM',
    WHITE: 'WHT',
    GREEN: 'GRN',
    BLUE: 'BLU',
    GREY: 'GRY',
    GRAY: 'GRY',
    OLIVE: 'OLV',
    NAVY: 'NVY',
    PINK: 'PNK',
    YELLOW: 'YLW',
    ORANGE: 'ORNG',
    MAROON: 'MRN',
    BEIGE: 'BEG',
    SILVER: 'SILV',
    PURPLE: 'PRP'
  };
  return map[s] || s;
}

function buildOptimizedThumbUrl(url) {
  if (!url || !url.includes('res.cloudinary.com') || !url.includes('/upload/')) return url;
  if (url.includes('/upload/f_auto,q_auto')) return url;
  return url.replace('/upload/', '/upload/f_auto,q_auto,w_480,h_600,c_fill/');
}

function configureCloudinaryIfPresent() {
  const cloudName = String(process.env.CLOUDINARY_CLOUD_NAME || '').trim().replace(/^["']|["']$/g, '');
  const apiKey = String(process.env.CLOUDINARY_API_KEY || '').trim().replace(/^["']|["']$/g, '');
  const apiSecret = String(process.env.CLOUDINARY_API_SECRET || '').trim().replace(/^["']|["']$/g, '');
  if (!cloudName || !apiKey || !apiSecret) return false;
  cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret, secure: true });
  return true;
}

function uploadBufferToCloudinary(buffer, opts) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(opts, (err, res) => {
      if (err) return reject(err);
      resolve(res);
    });
    stream.end(buffer);
  });
}

async function uploadImageUrlOnce(imageUrl, publicId) {
  try {
    const existing = await cloudinary.api.resource(publicId, { resource_type: 'image' });
    if (existing?.secure_url?.startsWith('https://')) {
      return { res: existing, skipped: true };
    }
  } catch (err) {
    if (!err || (err.http_code !== 404 && err.error?.http_code !== 404)) {
      // Proceed to upload with overwrite: false
    }
  }

  const opts = { public_id: publicId, overwrite: false, unique_filename: false, resource_type: 'image' };
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      try {
        return { res: await cloudinary.uploader.upload(imageUrl, opts), skipped: false };
      } catch (directErr) {
        const resp = await fetch(imageUrl, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
          }
        });
        if (!resp.ok) {
          throw new Error(`Direct upload failed (${directErr?.message || directErr}); HTTP ${resp.status}`);
        }
        const buf = Buffer.from(await resp.arrayBuffer());
        return { res: await uploadBufferToCloudinary(buf, opts), skipped: false };
      }
    } catch (err) {
      lastErr = err;
      if (attempt < 3) await new Promise((r) => setTimeout(r, 900 * attempt));
    }
  }
  throw lastErr;
}

function parseExcelBuffer(buffer, filePath) {
  const wb = XLSX.read(buffer, { type: 'buffer' });
  const records = [];
  const errors = [];

  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
    if (!rows || rows.length === 0) continue;

    const firstRow = rows[0].map(c => String(c || '').trim().toLowerCase());
    const hasHeaders = firstRow.includes('sku code') || firstRow.includes('style id') || firstRow.includes('seller sku code') || firstRow.includes('brand');

    if (hasHeaders) {
      const colIdx = {};
      firstRow.forEach((h, i) => { colIdx[h] = i; });
      const NULL_VALS = new Set(['', 'null', 'undefined', 'n/a', 'na', 'none']);
      const getVal = (row, ...keys) => {
        for (const k of keys) {
          if (colIdx[k] !== undefined && row[colIdx[k]] !== undefined && row[colIdx[k]] !== null) {
            const v = String(row[colIdx[k]]).trim();
            if (!NULL_VALS.has(v.toLowerCase())) return row[colIdx[k]];
          }
        }
        return '';
      };

      const hasSellerCol = colIdx['seller sku code'] !== undefined || colIdx['seller_sku_code'] !== undefined || colIdx['seller sku'] !== undefined;

      for (let r = 1; r < rows.length; r++) {
        const row = rows[r];
        if (!row || row.every(c => c === '' || c === null || c === undefined)) continue;

        let sellerSkuCode = String(getVal(row, 'seller sku code', 'seller_sku_code', 'seller sku')).trim();
        const rawSkuCode = String(getVal(row, 'sku code', 'sku_code')).trim();
        if (!sellerSkuCode && !hasSellerCol && rawSkuCode.includes('-')) {
          sellerSkuCode = rawSkuCode;
        }
        const skuCode = rawSkuCode || sellerSkuCode;
        const size = String(getVal(row, 'size')).trim();
        const mrp = Number(getVal(row, 'mrp')) || 0;
        const styleId = String(getVal(row, 'style id', 'style_id')).trim();
        const skuId = String(getVal(row, 'sku id', 'sku_id')).trim();
        const articleType = String(getVal(row, 'article type', 'article_type', 'category')).trim();
        const brandRaw = String(getVal(row, 'brand')).trim();
        const styleStatus = String(getVal(row, 'style status description', 'style status', 'status')).trim();
        const styleName = String(getVal(row, 'style name', 'style_name', 'product name', 'product_name')).trim();
        const explicitColour = String(getVal(row, 'colour', 'color')).trim();
        const myntraPage = String(getVal(row, 'myntra link', 'myntra url', 'myntra page', 'myntra_link')).trim();
        const van = String(getVal(row, 'van')).trim() || sellerSkuCode;
        const cataloguedDate = String(getVal(row, 'style catalogued date')).trim();

        const imageUrls = [];
        for (let i = 1; i <= 7; i++) {
          const u = String(getVal(row, `image url ${i}`, `image link ${i}`, `image_url_${i}`, `image_link_${i}`)).trim();
          if (u && /^https?:\/\//i.test(u) && !imageUrls.includes(u)) {
            imageUrls.push(u);
          }
        }

        if (!skuCode && !styleId) {
          errors.push({ file: filePath, reason: `Row ${r + 1} missing SKU code and Style ID`, severity: 'warning' });
          continue;
        }

        records.push({
          articleType,
          brand: normalizeBrandName(brandRaw, filePath),
          styleStatus: styleStatus || 'Active',
          styleId: styleId || slugify(sellerSkuCode).toUpperCase(),
          styleName: styleName || `${brandRaw} ${articleType}`.trim(),
          colour: explicitColour,
          size,
          sellerSkuCode,
          skuId,
          skuCode,
          van,
          mrp,
          myntraPage,
          imageUrls,
          cataloguedDate,
          sheetName,
          sourceFile: filePath
        });
      }
    } else {
      // Headerless TVSE format observed in Book2/Book4/Book5:
      // [0:size, 1:mrp, 2:styleId, 3:skuId, 4:articleType, 5:brand, 6:statusCode, 7:statusDesc, 8:styleName, 9:sellerSkuCode, 10:skuCode, 11:van]
      for (let r = 0; r < rows.length; r++) {
        const row = rows[r];
        if (!row || row.every(c => c === '' || c === null || c === undefined)) continue;

        const size = String(row[0] ?? '').trim();
        const mrp = Number(row[1]) || 0;
        const styleId = String(row[2] ?? '').trim();
        const skuId = String(row[3] ?? '').trim();
        const articleType = String(row[4] ?? '').trim();
        const brandRaw = String(row[5] ?? '').trim();
        const styleStatus = String(row[7] ?? row[6] ?? 'Active').trim();
        const styleName = String(row[8] ?? '').trim();
        const sellerSkuCode = String(row[9] ?? '').trim();
        const skuCode = String(row[10] ?? '').trim() || sellerSkuCode;
        const van = String(row[11] ?? '').trim() || sellerSkuCode;

        if (!skuCode && !styleId) {
          errors.push({ file: filePath, reason: `Headerless row ${r + 1} missing SKU code and Style ID`, severity: 'warning' });
          continue;
        }

        records.push({
          articleType,
          brand: normalizeBrandName(brandRaw, filePath),
          styleStatus: styleStatus === 'P' ? 'Active' : styleStatus || 'Active',
          styleId: styleId || slugify(sellerSkuCode).toUpperCase(),
          styleName: styleName || `${brandRaw} ${articleType}`.trim(),
          size,
          sellerSkuCode,
          skuId,
          skuCode,
          van,
          mrp,
          cataloguedDate: '',
          sourceFile: filePath
        });
      }
    }
  }

  return { records, errors };
}

async function runZipImport(zipBuffer, originalFilename, options = {}) {
  const { triggeredBy = 'system', io = null, clearExisting = false } = options;
  const uploadRoot = path.resolve(__dirname, '../uploads');
  const lsdxDir = path.join(uploadRoot, 'lsdx');
  const imgDir = path.join(uploadRoot, 'images');
  const thumbDir = path.join(uploadRoot, 'thumbnails');
  const logDir = path.resolve(__dirname, '../logs');

  for (const d of [lsdxDir, imgDir, thumbDir, logDir]) {
    if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
  }

  const jobId = `IMP-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const job = await ImportJob.create({
    jobId,
    filename: originalFilename,
    sourceType: 'zip',
    status: 'processing',
    progressPercent: 5,
    currentPhase: 'Extracting archive & nested ZIPs',
    triggeredBy
  });

  const emitProgress = (percent, phase) => {
    if (io) {
      io.emit('import:progress', { jobId, percent, phase });
    }
  };

  try {
    if (clearExisting) {
      await Promise.all([
        Brand.deleteMany({}),
        ProductStyle.deleteMany({}),
        Sku.deleteMany({}),
        LabelTemplate.deleteMany({ isCustom: { $ne: true } }),
        ProductImage.deleteMany({})
      ]);
    }

    const excelEntries = [];
    const lsdxEntries = [];
    const imageEntries = [];
    const urlEntries = [];
    const errors = [];
    let totalFilesProcessed = 0;

    async function walkZip(zipObj, prefix = '') {
      for (const entry of Object.values(zipObj.files)) {
        if (entry.dir) continue;
        totalFilesProcessed++;
        const fullPath = prefix ? `${prefix}/${entry.name}` : entry.name;
        const ext = path.extname(entry.name).toLowerCase();

        if (ext === '.zip') {
          try {
            const nestedBuf = await entry.async('nodebuffer');
            const nestedZip = await JSZip.loadAsync(nestedBuf);
            await walkZip(nestedZip, fullPath);
          } catch (e) {
            errors.push({ file: fullPath, reason: 'Failed to extract nested ZIP', severity: 'error', details: e.message });
          }
        } else if (ext === '.xlsx' || ext === '.xls' || ext === '.csv') {
          excelEntries.push({ fullPath, entry });
        } else if (ext === '.lsdx') {
          lsdxEntries.push({ fullPath, entry });
        } else if (ext === '.jpg' || ext === '.jpeg' || ext === '.png') {
          imageEntries.push({ fullPath, entry });
        } else if (ext === '.url') {
          urlEntries.push({ fullPath });
        } else {
          errors.push({ file: fullPath, reason: `Unsupported file extension (${ext}) preserved in log`, severity: 'info' });
        }
      }
    }

    const rootZip = await JSZip.loadAsync(zipBuffer);
    await walkZip(rootZip);

    emitProgress(15, `Found ${excelEntries.length} Excels, ${lsdxEntries.length} LSDX templates, ${imageEntries.length} images`);

    // 1. Ensure default printers from TVSE metadata exist
    const defaultPrinters = [
      { name: 'TSC TSPL-N (203 dpi)', model: 'TSC TSPL-N (203 dpi)', resolutionDpi: 203, widthMm: 70, heightMm: 50, isDefault: true },
      { name: 'Zenpert TSPL-N (203 dpi)', model: 'Zenpert TSPL-N (203 dpi)', resolutionDpi: 203, widthMm: 70, heightMm: 50, isDefault: false }
    ];
    for (const p of defaultPrinters) {
      await PrinterConfig.updateOne({ name: p.name }, { $setOnInsert: p }, { upsert: true });
    }

    // 2. Parse all Excel workbooks
    emitProgress(25, 'Parsing Excel product workbooks');
    const excelRecords = [];
    for (const { fullPath, entry } of excelEntries) {
      try {
        const buf = await entry.async('nodebuffer');
        const { records, errors: exErrs } = parseExcelBuffer(buf, fullPath);
        excelRecords.push(...records);
        errors.push(...exErrs);
      } catch (e) {
        errors.push({ file: fullPath, reason: 'Failed to parse Excel workbook', severity: 'error', details: e.message });
      }
    }

    // Index structures for matching
    const brandsMap = new Map();
    const stylesMap = new Map(); // key: `${brand}::${styleCode}`
    const skusList = [];
    const seenSkuKeys = new Set();
    let duplicateCount = 0;

    function ensureBrand(brandName) {
      const norm = normalizeBrandName(brandName);
      if (!brandsMap.has(norm)) {
        brandsMap.set(norm, {
          brandId: slugify(norm).toUpperCase(),
          name: norm,
          slug: slugify(norm),
          folderName: norm,
          description: `${norm} apparel collection imported from TVSE product archive`,
          status: 'Active',
          accentColor: BRAND_ACCENTS[norm] || '#2563EB'
        });
      }
      return norm;
    }

    // Seed all 9 known brands even if some only have LSDX files
    for (const b of KNOWN_BRANDS) ensureBrand(b);

    // Process Excel records into Styles & SKUs
    for (const rec of excelRecords) {
      const brand = ensureBrand(rec.brand);
      const { styleCode, colour, size } = parseStyleAndColourFromCode(rec.sellerSkuCode || rec.van, rec.size);
      const styleKey = `${brand}::${styleCode}`;
      const { category, subcategory, articleType } = inferCategoryAndSubcategory(rec.articleType, rec.styleName, rec.sourceFile);

      if (!stylesMap.has(styleKey)) {
        stylesMap.set(styleKey, {
          styleId: rec.styleId || styleCode,
          styleCode,
          styleName: rec.styleName || styleCode,
          brand,
          articleType,
          category,
          subcategory,
          status: rec.styleStatus === 'Active' ? 'Active' : 'Needs Review',
          sourceFolder: path.posix.dirname(rec.sourceFile),
          sourceFiles: [rec.sourceFile],
          sourceType: 'excel',
          verificationStatus: 'verified',
          verificationNotes: [],
          colours: new Set(),
          sizes: new Set(),
          mrps: [],
          cataloguedDate: rec.cataloguedDate || ''
        });
      }

      const styleObj = stylesMap.get(styleKey);
      styleObj.colours.add(colour);
      styleObj.sizes.add(size);
      if (rec.mrp > 0) styleObj.mrps.push(rec.mrp);
      if (!styleObj.sourceFiles.includes(rec.sourceFile)) styleObj.sourceFiles.push(rec.sourceFile);

      const skuUniqueKey = `${brand}::${rec.skuCode}::${rec.sellerSkuCode}`;
      const isDuplicate = seenSkuKeys.has(skuUniqueKey);
      if (isDuplicate) duplicateCount++;
      seenSkuKeys.add(skuUniqueKey);

      skusList.push({
        styleKey,
        styleId: styleObj.styleId,
        styleCode,
        brand,
        sellerSkuCode: rec.sellerSkuCode,
        skuId: rec.skuId,
        skuCode: rec.skuCode,
        van: rec.van,
        colour,
        size,
        mrp: rec.mrp,
        barcodeValue: rec.skuCode || rec.sellerSkuCode,
        barcodeType: /^\d{13}$/.test(rec.skuCode) ? 'EAN13' : /^\d{8}$/.test(rec.skuCode) ? 'EAN8' : 'CODE128',
        status: 'Active',
        sourceFile: rec.sourceFile,
        sourceType: 'excel',
        verificationStatus: (!rec.mrp || !rec.skuCode) ? 'needs_review' : 'verified',
        verificationNotes: !rec.mrp ? ['Missing MRP in Excel'] : [],
        isDuplicate,
        duplicateOf: isDuplicate ? rec.skuCode : ''
      });
    }

    // 3. Process Images
    emitProgress(40, `Processing ${imageEntries.length} product photographs`);
    const savedImages = [];
    for (let i = 0; i < imageEntries.length; i++) {
      const { fullPath, entry } = imageEntries[i];
      try {
        const buf = await entry.async('nodebuffer');
        const originalFilename = path.posix.basename(fullPath);
        const hash = crypto.createHash('md5').update(fullPath).digest('hex').slice(0, 8);
        const safeName = `${hash}_${originalFilename.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        const storedPath = path.join(imgDir, safeName);
        const thumbPath = path.join(thumbDir, safeName);

        fs.writeFileSync(storedPath, buf);
        const meta = await sharp(buf).metadata();
        await sharp(buf).resize(480, 600, { fit: 'cover' }).jpeg({ quality: 82 }).toFile(thumbPath);

        // Infer brand, styleCode, colour from path e.g. TVSE FILES/MAST & HARBOUR/ZIP STYLES/MT-HAR-ZP- 11 COLOURS/MT-HAR-ZP-CRM/CRM/0A0A7482.JPG
        const parts = fullPath.split('/').filter(Boolean);
        const brand = ensureBrand(parts[1] || '');
        let styleCode = '';
        let colour = '';

        // Look for segment like MT-HAR-ZP-CRM
        for (let p = parts.length - 2; p >= 2; p--) {
          const seg = parts[p];
          if (seg.includes('-') && !seg.toUpperCase().includes('COLOURS')) {
            const parsed = parseStyleAndColourFromCode(seg);
            styleCode = parsed.styleCode;
            colour = parsed.colour;
            break;
          }
        }
        if (!colour && parts.length >= 2) {
          colour = parts[parts.length - 2].toUpperCase();
        }

        savedImages.push({
          filename: safeName,
          originalFilename,
          storedPath,
          thumbnailPath: thumbPath,
          urlPath: `/uploads/images/${safeName}`,
          thumbnailUrl: `/uploads/thumbnails/${safeName}`,
          mimeType: meta.format === 'png' ? 'image/png' : 'image/jpeg',
          width: meta.width || 0,
          height: meta.height || 0,
          sizeBytes: buf.length,
          brand,
          styleId: '',
          styleCode,
          colour,
          skuAssociation: styleCode && colour ? `${styleCode}-${colour}` : '',
          imageSource: fullPath,
          verificationStatus: styleCode ? 'verified' : 'needs_review'
        });
      } catch (e) {
        errors.push({ file: fullPath, reason: 'Image processing failed', severity: 'warning', details: e.message });
      }
    }

    // 4. Process LSDX files (3,759 files) in batches
    emitProgress(55, `Parsing ${lsdxEntries.length} LSDX label design files`);
    const templatesToInsert = [];
    const matchedStyleKeys = new Set();
    let unmatchedLabels = 0;

    for (let i = 0; i < lsdxEntries.length; i++) {
      const { fullPath, entry } = lsdxEntries[i];
      if (i % 400 === 0 && i > 0) {
        const pct = 55 + Math.round((i / lsdxEntries.length) * 25);
        emitProgress(pct, `Parsed ${i} / ${lsdxEntries.length} LSDX templates`);
      }

      try {
        const xmlStr = await entry.async('string');
        const hash = crypto.createHash('md5').update(fullPath).digest('hex').slice(0, 10);
        const baseName = path.posix.basename(fullPath);
        const lsdxStoredName = `${hash}_${baseName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        const lsdxStoredPath = path.join(lsdxDir, lsdxStoredName);
        fs.writeFileSync(lsdxStoredPath, xmlStr, 'utf8');

        const parsed = parseLsdxXml(xmlStr, fullPath);
        const pathParts = fullPath.split('/').filter(Boolean);
        const folderBrand = pathParts[1] || '';
        const brand = ensureBrand(parsed.extractedFields.brand || folderBrand);

        const baseNoExt = baseName.replace(/\.lsdx$/i, '');
        const codeHint = parsed.extractedFields.articleNo
          ? `${parsed.extractedFields.articleNo}-${parsed.extractedFields.size || ''}`
          : baseNoExt;
        const { styleCode, colour, size } = parseStyleAndColourFromCode(codeHint, parsed.extractedFields.size);
        const styleKey = `${brand}::${styleCode}`;

        // If this style wasn't in Excel, create a product style & SKU from LSDX + folder metadata (never discard!)
        if (!stylesMap.has(styleKey)) {
          const { category, subcategory, articleType } = inferCategoryAndSubcategory(
            parsed.extractedFields.productType,
            styleCode,
            fullPath
          );
          stylesMap.set(styleKey, {
            styleId: styleCode,
            styleCode,
            styleName: `${brand} ${styleCode} ${subcategory || category}`.trim(),
            brand,
            articleType,
            category,
            subcategory,
            status: 'Active',
            sourceFolder: path.posix.dirname(fullPath),
            sourceFiles: [fullPath],
            sourceType: 'lsdx',
            verificationStatus: parsed.extractedFields.mrp ? 'verified' : 'needs_review',
            verificationNotes: parsed.extractedFields.mrp ? [] : ['Derived from LSDX/folder (no Excel workbook)'],
            colours: new Set([colour]),
            sizes: new Set([size]),
            mrps: parsed.extractedFields.mrp ? [parsed.extractedFields.mrp] : [],
            cataloguedDate: ''
          });
        } else {
          const st = stylesMap.get(styleKey);
          st.colours.add(colour);
          st.sizes.add(size);
          if (parsed.extractedFields.mrp && st.mrps.length === 0) {
            st.mrps.push(parsed.extractedFields.mrp);
          }
        }

        // Also ensure SKU exists if not already imported from Excel
        const lsdxSkuCode = parsed.extractedFields.skuCode || baseNoExt.toUpperCase();
        const sellerSku = `${styleCode}-${colour}-${size}`;
        const skuUniqueKey = `${brand}::${lsdxSkuCode}::${sellerSku}`;
        const altUniqueKey = `${brand}::${lsdxSkuCode}::${baseNoExt.toUpperCase()}`;

        if (!seenSkuKeys.has(skuUniqueKey) && !seenSkuKeys.has(altUniqueKey)) {
          seenSkuKeys.add(skuUniqueKey);
          skusList.push({
            styleKey,
            styleId: stylesMap.get(styleKey).styleId,
            styleCode,
            brand,
            sellerSkuCode: sellerSku,
            skuId: lsdxSkuCode.replace(/^[A-Z]+/, ''),
            skuCode: lsdxSkuCode,
            van: sellerSku,
            colour,
            size,
            mrp: parsed.extractedFields.mrp || 0,
            barcodeValue: parsed.extractedFields.barcodeValue || lsdxSkuCode,
            barcodeType: /^\d{13}$/.test(lsdxSkuCode) ? 'EAN13' : /^\d{8}$/.test(lsdxSkuCode) ? 'EAN8' : 'CODE128',
            status: 'Active',
            sourceFile: fullPath,
            sourceType: 'lsdx',
            verificationStatus: parsed.extractedFields.mrp && parsed.extractedFields.skuCode ? 'verified' : 'needs_review',
            verificationNotes: !parsed.extractedFields.skuCode ? ['SKU code inferred from LSDX filename'] : [],
            isDuplicate: false,
            duplicateOf: ''
          });
        }

        const isMatched = Boolean(styleCode && parsed.valid);
        if (isMatched) matchedStyleKeys.add(styleKey);
        else unmatchedLabels++;

        templatesToInsert.push({
          templateName: baseNoExt,
          brand,
          category: stylesMap.get(styleKey)?.category || 'Unclassified',
          styleId: stylesMap.get(styleKey)?.styleId || styleCode,
          styleCode,
          skuCode: lsdxSkuCode,
          sellerSkuCode: sellerSku,
          originalLsdxPath: fullPath,
          lsdxStoredPath,
          printerModel: parsed.printerModel,
          printerResolution: parsed.printerResolution,
          labelWidthMm: parsed.labelWidthMm,
          labelHeightMm: parsed.labelHeightMm,
          paperWidthMm: parsed.paperWidthMm,
          paperHeightMm: parsed.paperHeightMm,
          orientation: parsed.orientation,
          rows: parsed.rows,
          cols: parsed.cols,
          rowGapMm: parsed.rowGapMm,
          colGapMm: parsed.colGapMm,
          isCustom: false,
          isDefault: false,
          compatibilityMode: parsed.compatibilityMode,
          matchStatus: isMatched ? 'matched' : 'unmatched',
          extractedFields: parsed.extractedFields,
          rawMetadata: {
            printerDev: parsed.printerDev,
            drawObjectCount: parsed.drawObjects.length,
            variableCount: Object.keys(parsed.variables).length
          },
          elements: parsed.elements
        });
      } catch (e) {
        errors.push({ file: fullPath, reason: 'Failed to parse LSDX XML', severity: 'error', details: e.message });
        unmatchedLabels++;
      }
    }

    emitProgress(82, 'Writing Brands, Styles, SKUs, Images & Label Templates to MongoDB');

    // 5. Save Brands
    const brandDocs = await Brand.insertMany(Array.from(brandsMap.values()), { ordered: false }).catch(async () => {
      for (const b of brandsMap.values()) {
        await Brand.updateOne({ name: b.name }, { $set: b }, { upsert: true });
      }
      return Brand.find({});
    });
    const brandIdMap = new Map(brandDocs.map(b => [b.name, b._id]));

    // Match images to styles
    const imagesByStyleKey = new Map();
    for (const img of savedImages) {
      const k = `${img.brand}::${img.styleCode}`;
      if (!imagesByStyleKey.has(k)) imagesByStyleKey.set(k, []);
      imagesByStyleKey.get(k).push(img.urlPath);
    }

    // Count templates & SKUs per style
    const templateCountByStyle = new Map();
    const matchedSkuCodes = new Set();
    for (const t of templatesToInsert) {
      const k = `${t.brand}::${t.styleCode}`;
      templateCountByStyle.set(k, (templateCountByStyle.get(k) || 0) + 1);
      if (t.skuCode) matchedSkuCodes.add(t.skuCode);
    }

    const skuCountByStyle = new Map();
    for (const s of skusList) {
      skuCountByStyle.set(s.styleKey, (skuCountByStyle.get(s.styleKey) || 0) + 1);
    }

    // Save ProductStyles
    let missingImagesCount = 0;
    let needsReviewCount = 0;
    const allColours = new Set();
    const allSizes = new Set();

    const styleDocsPayload = [];
    for (const [key, st] of stylesMap.entries()) {
      const imgs = imagesByStyleKey.get(key) || [];
      if (imgs.length === 0) missingImagesCount++;
      if (st.verificationStatus === 'needs_review') needsReviewCount++;
      st.colours.forEach(c => allColours.add(c));
      st.sizes.forEach(sz => allSizes.add(sz));

      const mrpMin = st.mrps.length ? Math.min(...st.mrps) : 0;
      const mrpMax = st.mrps.length ? Math.max(...st.mrps) : 0;

      styleDocsPayload.push({
        styleId: st.styleId,
        styleCode: st.styleCode,
        styleName: st.styleName,
        brand: st.brand,
        brandRef: brandIdMap.get(st.brand),
        articleType: st.articleType,
        category: st.category,
        subcategory: st.subcategory,
        primaryImage: imgs[0] || '',
        images: imgs,
        status: st.status,
        sourceFolder: st.sourceFolder,
        sourceFiles: st.sourceFiles,
        sourceType: st.sourceType,
        verificationStatus: st.verificationStatus,
        verificationNotes: st.verificationNotes,
        colours: Array.from(st.colours),
        sizes: Array.from(st.sizes),
        mrpMin,
        mrpMax,
        skuCount: skuCountByStyle.get(key) || 0,
        labelTemplateCount: templateCountByStyle.get(key) || 0,
        cataloguedDate: st.cataloguedDate
      });
    }

    const insertedStyles = await ProductStyle.insertMany(styleDocsPayload, { ordered: false });
    const styleRefMap = new Map(insertedStyles.map(s => [`${s.brand}::${s.styleCode}`, s._id]));

    // Save SKUs in batches
    const skuDocsPayload = skusList.map(s => ({
      styleRef: styleRefMap.get(s.styleKey),
      styleId: s.styleId,
      styleCode: s.styleCode,
      brand: s.brand,
      sellerSkuCode: s.sellerSkuCode,
      skuId: s.skuId,
      skuCode: s.skuCode,
      van: s.van,
      colour: s.colour,
      size: s.size,
      mrp: s.mrp,
      barcodeValue: s.barcodeValue,
      barcodeType: s.barcodeType,
      status: s.status,
      sourceFile: s.sourceFile,
      sourceType: s.sourceType,
      verificationStatus: s.verificationStatus,
      verificationNotes: s.verificationNotes,
      isDuplicate: s.isDuplicate,
      duplicateOf: s.duplicateOf,
      hasLabelTemplate: matchedSkuCodes.has(s.skuCode) || (templateCountByStyle.get(s.styleKey) || 0) > 0
    }));

    for (let i = 0; i < skuDocsPayload.length; i += 500) {
      await Sku.insertMany(skuDocsPayload.slice(i, i + 500), { ordered: false });
    }

    // Save ProductImages
    if (savedImages.length > 0) {
      await ProductImage.insertMany(savedImages, { ordered: false });
    }

    // Save LabelTemplates in batches
    for (let i = 0; i < templatesToInsert.length; i += 500) {
      await LabelTemplate.insertMany(templatesToInsert.slice(i, i + 500), { ordered: false });
    }

    // Ensure a global Default Retail Hangtag template exists
    const existingDefault = await LabelTemplate.findOne({ isDefault: true });
    if (!existingDefault) {
      await LabelTemplate.create({
        templateName: 'THREADSTOCK Default Retail Hangtag (70x50mm)',
        brand: 'GLOBAL',
        category: 'ALL',
        printerModel: 'TSC TSPL-N (203 dpi)',
        printerResolution: 203,
        labelWidthMm: 70,
        labelHeightMm: 50,
        paperWidthMm: 72,
        paperHeightMm: 50,
        orientation: 'landscape',
        isCustom: true,
        isDefault: true,
        compatibilityMode: 'custom_canvas',
        matchStatus: 'custom',
        elements: [
          { id: 'def-brand', type: 'field', fieldKey: 'brand', label: 'Brand', text: '{{brand}}', x: 14, y: 10, width: 200, height: 22, fontSize: 13, fontWeight: 'bold', color: '#111111' },
          { id: 'def-style', type: 'field', fieldKey: 'styleCode', label: 'Style Code', text: 'Style: {{styleCode}}', x: 14, y: 34, width: 200, height: 16, fontSize: 9, fontWeight: 'bold', color: '#333333' },
          { id: 'def-cs', type: 'field', fieldKey: 'colourSize', label: 'Colour & Size', text: '{{colour}}  •  Size {{size}}', x: 14, y: 54, width: 200, height: 16, fontSize: 9, fontWeight: 'normal', color: '#222222' },
          { id: 'def-mrp', type: 'field', fieldKey: 'mrp', label: 'MRP', text: 'MRP ₹{{mrp}} (Incl. of all taxes)', x: 14, y: 74, width: 220, height: 18, fontSize: 10, fontWeight: 'bold', color: '#111111' },
          { id: 'def-bc', type: 'barcode', fieldKey: 'barcodeValue', label: 'Barcode', text: '{{barcodeValue}}', x: 14, y: 98, width: 220, height: 54, barcodeType: 'CODE128', showText: true, color: '#000000' },
          { id: 'def-sku', type: 'field', fieldKey: 'sellerSkuCode', label: 'Seller SKU', text: '{{sellerSkuCode}}', x: 14, y: 158, width: 240, height: 14, fontSize: 8, fontWeight: 'normal', color: '#555555' }
        ]
      });
    }

    // Write downloadable import report
    const summary = {
      totalFilesProcessed,
      successfulImports: totalFilesProcessed - errors.filter(e => e.severity === 'error').length,
      failedImports: errors.filter(e => e.severity === 'error').length,
      totalBrands: brandDocs.length,
      totalStyles: insertedStyles.length,
      totalSkus: skuDocsPayload.length,
      totalColours: allColours.size,
      totalSizes: allSizes.size,
      totalImages: savedImages.length,
      totalLsdxTemplates: templatesToInsert.length,
      duplicateRecords: duplicateCount,
      unmatchedLabels,
      missingImages: missingImagesCount,
      needsReviewCount,
      urlShortcutsPreserved: urlEntries.length
    };

    const reportPath = path.join(logDir, `import-report-${jobId}.json`);
    fs.writeFileSync(reportPath, JSON.stringify({ jobId, filename: originalFilename, summary, errors, urlShortcuts: urlEntries.map(u => u.fullPath) }, null, 2));

    job.status = 'completed';
    job.progressPercent = 100;
    job.currentPhase = 'Import completed';
    job.completedAt = new Date();
    job.summary = summary;
    job.errors = errors.slice(0, 500);
    job.reportPath = reportPath;
    await job.save();

    emitProgress(100, 'Import completed');
    return job;
  } catch (err) {
    job.status = 'failed';
    job.currentPhase = `Failed: ${err.message}`;
    job.errors.push({ file: originalFilename, reason: err.message, severity: 'error' });
    await job.save();
    emitProgress(100, `Failed: ${err.message}`);
    throw err;
  }
}

async function runExcelImport(
  buffer,
  originalFilename,
  { triggeredBy = 'system', io = null, replaceMaster = false, clearExisting = false } = {}
) {
  const jobId = `IMP-XLSX-${Date.now()}`;
  const job = await ImportJob.create({
    jobId,
    filename: originalFilename,
    sourceType: 'xlsx',
    status: 'processing',
    progressPercent: 10,
    currentPhase: 'Parsing & validating Excel listing workbook',
    triggeredBy
  });

  const emitProgress = (percent, phase) => {
    if (io) io.emit('import:progress', { jobId, percent, phase });
  };

  try {
    emitProgress(20, 'Staging and validating Excel sheets (removing null data)');
    const { records, errors } = parseExcelBuffer(buffer, originalFilename);
    const myntraParsed = parseMyntraListingWorkbook(buffer);

    if (records.length === 0) {
      throw new Error('No valid product rows found in the uploaded Excel file. Previous active master data remains unchanged.');
    }

    // Stage everything in memory first, grouped STRICTLY by exact Myntra styleId
    const brandsMap = new Map();
    const stylesMap = new Map();
    const skusList = [];
    const seenSkuCodes = new Set();
    const allColours = new Set();
    const allSizes = new Set();
    let duplicateCount = 0;

    function ensureBrand(brandName) {
      const norm = normalizeBrandName(brandName);
      if (!brandsMap.has(norm)) {
        brandsMap.set(norm, {
          brandId: slugify(norm).toUpperCase(),
          name: norm,
          slug: slugify(norm),
          folderName: norm,
          description: `${norm} apparel collection imported from master Excel listing sheet`,
          status: 'Active',
          accentColor: BRAND_ACCENTS[norm] || '#2563EB'
        });
      }
      return norm;
    }

    for (const rec of records) {
      const brand = ensureBrand(rec.brand);
      const parsedCode = parseStyleAndColourFromCode(rec.sellerSkuCode || rec.van, rec.size);
      const styleCode = parsedCode.styleCode;
      const colour = (parsedCode.colour && parsedCode.colour !== 'UNSPECIFIED')
        ? parsedCode.colour
        : (normalizeColourToken(rec.colour) || 'UNSPECIFIED');
      const size = parsedCode.size;
      const exactStyleId = String(rec.styleId || '').trim();
      const styleKey = exactStyleId || `${brand}::${styleCode}`;
      const { category, subcategory, articleType } = inferCategoryAndSubcategory(rec.articleType, rec.styleName, rec.sourceFile);
      const sheetName = String(rec.sheetName || '').trim();

      if (colour) allColours.add(colour);
      if (size) allSizes.add(size);

      if (!stylesMap.has(styleKey)) {
        stylesMap.set(styleKey, {
          styleId: exactStyleId,
          styleCode,
          styleName: rec.styleName || '',
          brand,
          articleType,
          category,
          subcategory,
          status: rec.styleStatus === 'Active' ? 'Active' : rec.styleStatus === 'Inactive' ? 'Inactive' : rec.styleStatus === 'On Hold' ? 'On Hold' : 'Active',
          sourceFolder: 'EXCEL_MASTER_SHEET',
          sourceFiles: [originalFilename],
          sourceType: 'excel',
          verificationStatus: 'verified',
          verificationNotes: [],
          colours: new Set(),
          sizes: new Set(),
          sellerSkuCodes: new Set(),
          skuIds: new Set(),
          sheets: new Set(),
          imageUrls: [],
          myntraPage: rec.myntraPage || '',
          mrps: [],
          cataloguedDate: rec.cataloguedDate || ''
        });
      }

      const styleObj = stylesMap.get(styleKey);
      if (colour) styleObj.colours.add(colour);
      if (size) styleObj.sizes.add(size);
      if (rec.sellerSkuCode) styleObj.sellerSkuCodes.add(rec.sellerSkuCode);
      if (rec.skuId) styleObj.skuIds.add(rec.skuId);
      if (sheetName) styleObj.sheets.add(sheetName);
      if (!styleObj.myntraPage && rec.myntraPage) styleObj.myntraPage = rec.myntraPage;
      for (const u of (rec.imageUrls || [])) {
        if (u && !styleObj.imageUrls.includes(u)) styleObj.imageUrls.push(u);
      }
      if (rec.mrp > 0) styleObj.mrps.push(rec.mrp);
      if (!styleObj.styleName && rec.styleName) styleObj.styleName = rec.styleName;
      if (!styleObj.cataloguedDate && rec.cataloguedDate) styleObj.cataloguedDate = rec.cataloguedDate;

      const skuKey = String(rec.skuCode || '').trim();
      if (!skuKey) {
        errors.push({ file: originalFilename, reason: `Skipped row for style ${exactStyleId || styleCode}: missing SKU code`, severity: 'warning' });
        continue;
      }
      if (seenSkuCodes.has(skuKey)) {
        duplicateCount++;
        continue;
      }
      seenSkuCodes.add(skuKey);

      skusList.push({
        styleKey,
        styleId: exactStyleId,
        styleCode,
        brand,
        sellerSkuCode: rec.sellerSkuCode,
        skuId: rec.skuId,
        skuCode: skuKey,
        van: rec.van,
        colour,
        size,
        mrp: rec.mrp,
        barcodeValue: skuKey,
        barcodeType: /^\d{13}$/.test(skuKey) ? 'EAN13' : /^\d{8}$/.test(skuKey) ? 'EAN8' : 'CODE128',
        status: 'Active',
        sourceFile: originalFilename,
        sourceType: 'excel',
        verificationStatus: (!rec.mrp || !skuKey) ? 'needs_review' : 'verified',
        verificationNotes: !rec.mrp ? ['Missing MRP in Excel'] : []
      });
    }

    if (stylesMap.size === 0 || skusList.length === 0) {
      throw new Error('Validation failed: 0 valid styles/SKUs extracted. Previous active master data remains unchanged.');
    }

    // Safe upsert mode: Excel imports NEVER wipe existing ProductStyles, SKUs, or images.
    if (clearExisting === true) {
      errors.push({
        file: originalFilename,
        reason: 'Full wipe skipped for Excel import to protect existing styles, colour photos, and Cloudinary links.',
        severity: 'info'
      });
    }

    emitProgress(55, `Upserting ${brandsMap.size} brands and ${stylesMap.size} styles (by exact Style ID)`);
    for (const b of brandsMap.values()) {
      await Brand.findOneAndUpdate(
        { name: b.name },
        { $setOnInsert: b },
        { upsert: true, new: true }
      );
    }
    const allBrands = await Brand.find({}).lean();
    const brandIdMap = new Map(allBrands.map(b => [b.name, b._id]));

    // Load existing ProductStyles so we NEVER clear cloudinaryUrl, hasImage, colourImages, or overwrite non-empty fields with blanks
    const incomingStyleIds = Array.from(stylesMap.values()).map(s => s.styleId).filter(Boolean);
    const existingStylesList = await ProductStyle.find({ styleId: { $in: incomingStyleIds } }).lean();
    const existingStyleById = new Map(existingStylesList.map(st => [String(st.styleId), st]));

    // Match existing ProductImages strictly by exact styleId (never loosely by styleCode)
    const existingImages = incomingStyleIds.length
      ? await ProductImage.find({ styleId: { $in: incomingStyleIds } }).sort({ isPrimary: -1, createdAt: 1 }).lean()
      : [];
    const imagesByStyleId = new Map();
    for (const im of existingImages) {
      const sid = String(im.styleId || '').trim();
      if (!sid) continue;
      if (!imagesByStyleId.has(sid)) imagesByStyleId.set(sid, []);
      imagesByStyleId.get(sid).push(im);
    }

    // Auto-upload any image link 1..7 columns directly to Cloudinary (once per style, skips existing)
    const cloudinaryReady = configureCloudinaryIfPresent();
    const uploadedUrlsByStyleId = new Map();
    if (cloudinaryReady) {
      const stylesWithNewLinks = Array.from(stylesMap.values()).filter(s => s.styleId && s.imageUrls.length > 0);
      if (stylesWithNewLinks.length > 0) {
        emitProgress(62, `Syncing image links for ${stylesWithNewLinks.length} style(s) to Cloudinary`);
        for (const s of stylesWithNewLinks) {
          const uploadedDocs = [];
          const primaryColour = Array.from(s.colours).find(c => c && c !== 'UNSPECIFIED') || 'UNSPECIFIED';
          for (let i = 0; i < s.imageUrls.length; i++) {
            const imgNum = i + 1;
            const publicId = `products/${s.styleId}/${imgNum}`;
            const existingImg = existingImages.find(im => im.cloudinaryPublicId === publicId && im.cloudinaryUrl);
            if (existingImg) {
              uploadedDocs.push(existingImg);
              continue;
            }
            try {
              const { res } = await uploadImageUrlOnce(s.imageUrls[i], publicId);
              const saved = await ProductImage.findOneAndUpdate(
                { cloudinaryPublicId: res.public_id },
                {
                  $set: {
                    filename: String(imgNum),
                    originalFilename: `${s.styleId}_${imgNum}.${res.format || 'jpg'}`,
                    storedPath: '',
                    thumbnailPath: '',
                    urlPath: res.secure_url,
                    thumbnailUrl: buildOptimizedThumbUrl(res.secure_url),
                    cloudinaryUrl: res.secure_url,
                    cloudinaryPublicId: res.public_id,
                    cloudinaryFolder: `products/${s.styleId}`,
                    isPrimary: imgNum === 1,
                    mimeType: res.format === 'png' ? 'image/png' : res.format === 'webp' ? 'image/webp' : 'image/jpeg',
                    width: res.width || 0,
                    height: res.height || 0,
                    sizeBytes: res.bytes || 0,
                    brand: s.brand,
                    styleId: s.styleId,
                    styleCode: s.styleCode,
                    colour: primaryColour,
                    skuAssociation: `${s.styleCode}-${primaryColour}`,
                    imageSource: 'cloudinary_upload',
                    verificationStatus: 'verified'
                  }
                },
                { upsert: true, new: true }
              ).lean();
              uploadedDocs.push(saved);
              if (!imagesByStyleId.has(s.styleId)) imagesByStyleId.set(s.styleId, []);
              imagesByStyleId.get(s.styleId).push(saved);
            } catch (uploadErr) {
              errors.push({ file: originalFilename, reason: `Image upload failed for ${publicId}: ${uploadErr.message}`, severity: 'warning' });
            }
          }
          if (uploadedDocs.length > 0) {
            uploadedUrlsByStyleId.set(s.styleId, uploadedDocs);
          }
        }
      }
    }

    const styleOps = [];
    for (const [key, s] of stylesMap.entries()) {
      const existing = s.styleId ? existingStyleById.get(String(s.styleId)) : null;
      const uploadedDocs = s.styleId ? (uploadedUrlsByStyleId.get(String(s.styleId)) || []) : [];
      const matchedImgDocs = uploadedDocs.length > 0 ? uploadedDocs : (s.styleId ? (imagesByStyleId.get(String(s.styleId)) || []) : []);
      const matchedUrls = Array.from(new Set(matchedImgDocs.map(i => i.cloudinaryUrl || i.urlPath).filter(Boolean)));
      const matchedCloudUrl = matchedImgDocs.find(i => i.isPrimary && i.cloudinaryUrl)?.cloudinaryUrl
        || matchedImgDocs.find(i => i.cloudinaryUrl)?.cloudinaryUrl
        || '';
      const matchedCloudPubId = matchedImgDocs.find(i => i.isPrimary && i.cloudinaryPublicId)?.cloudinaryPublicId
        || matchedImgDocs.find(i => i.cloudinaryPublicId)?.cloudinaryPublicId
        || '';

      const setFields = {
        styleId: s.styleId || existing?.styleId || key,
        styleCode: s.styleCode || existing?.styleCode || '',
        brand: s.brand || existing?.brand || '',
        brandRef: brandIdMap.get(s.brand) || existing?.brandRef,
        sourceType: 'excel',
        verificationStatus: 'verified'
      };

      // Only update non-empty text fields; never overwrite existing values with blanks
      const keepIfBlank = (field, incoming) => {
        const val = String(incoming || '').trim();
        if (val) setFields[field] = val;
        else if (existing && existing[field]) setFields[field] = existing[field];
      };
      keepIfBlank('styleName', s.styleName);
      keepIfBlank('articleType', s.articleType);
      keepIfBlank('category', s.category);
      keepIfBlank('subcategory', s.subcategory);
      keepIfBlank('status', s.status);
      keepIfBlank('cataloguedDate', s.cataloguedDate);

      // Build/preserve Myntra page link from incoming column, existing value, or exact numeric styleId
      const incomingMyntra = String(s.myntraPage || '').trim();
      const existingMyntra = String(existing?.myntraPage || '').trim();
      if (incomingMyntra) {
        setFields.myntraPage = incomingMyntra;
      } else if (existingMyntra) {
        setFields.myntraPage = existingMyntra;
      } else if (/^\d+$/.test(String(setFields.styleId))) {
        setFields.myntraPage = `https://www.myntra.com/${setFields.styleId}`;
      }

      // Preserve & merge sheets without clearing existing sheet names
      const incomingSheets = Array.from(s.sheets).filter(Boolean);
      const mergedSheets = Array.from(new Set([...(existing?.allSheets || []).filter(Boolean), ...incomingSheets]));
      if (mergedSheets.length > 0) {
        setFields.allSheets = mergedSheets;
        setFields.sheet = existing?.sheet || mergedSheets[0];
      } else if (existing?.sheet) {
        setFields.sheet = existing.sheet;
      }

      // Preserve cloudinaryUrl, cloudinaryPublicId, primaryImage, images, hasImage, colourImages
      const nextCloudUrl = matchedCloudUrl && uploadedDocs.length > 0
        ? matchedCloudUrl
        : (String(existing?.cloudinaryUrl || '').trim() || matchedCloudUrl);
      const nextCloudPubId = matchedCloudPubId && uploadedDocs.length > 0
        ? matchedCloudPubId
        : (String(existing?.cloudinaryPublicId || '').trim() || matchedCloudPubId);
      const nextPrimary = uploadedDocs.length > 0 && matchedCloudUrl
        ? matchedCloudUrl
        : (String(existing?.primaryImage || '').trim() || nextCloudUrl || matchedUrls[0] || '');
      const existingImgs = Array.isArray(existing?.images) ? existing.images.filter(Boolean) : [];
      const mergedImages = uploadedDocs.length > 0
        ? matchedUrls
        : (existingImgs.length > 0 ? existingImgs : matchedUrls);

      if (nextCloudUrl) setFields.cloudinaryUrl = nextCloudUrl;
      if (nextCloudPubId) setFields.cloudinaryPublicId = nextCloudPubId;
      if (nextPrimary) setFields.primaryImage = nextPrimary;
      if (mergedImages.length > 0) setFields.images = mergedImages;
      setFields.hasImage = Boolean(existing?.hasImage || nextCloudUrl || nextPrimary);

      const mergedColourImages = { ...(existing?.colourImages || {}) };
      const primaryColour = Array.from(s.colours).find(c => c && c !== 'UNSPECIFIED') || '';
      if (primaryColour && nextCloudUrl && !mergedColourImages[primaryColour]) {
        mergedColourImages[primaryColour] = nextCloudUrl;
      }
      if (Object.keys(mergedColourImages).length > 0) {
        setFields.colourImages = mergedColourImages;
      }

      const upsertFilter = s.styleId ? { styleId: s.styleId } : { brand: s.brand, styleCode: s.styleCode };
      styleOps.push({
        updateOne: {
          filter: upsertFilter,
          update: {
            $set: setFields,
            $addToSet: { sourceFiles: originalFilename }
          },
          upsert: true
        }
      });
    }
    if (styleOps.length > 0) await ProductStyle.bulkWrite(styleOps, { ordered: false });

    const touchedStyles = await ProductStyle.find({ styleId: { $in: incomingStyleIds } }).select('_id styleId brand styleCode primaryImage cloudinaryUrl').lean();
    const styleIdMap = new Map();
    const styleMetaMap = new Map();
    for (const st of touchedStyles) {
      if (st.styleId) {
        styleIdMap.set(String(st.styleId), st._id);
        styleMetaMap.set(String(st.styleId), st);
      }
    }

    // Match existing SKUs by skuCode first, then sellerSkuCode (prevents duplicates on short new-style sheets)
    const incomingSkuCodes = skusList.map(k => k.skuCode).filter(Boolean);
    const incomingSellerSkus = skusList.map(k => k.sellerSkuCode).filter(Boolean);
    const existingSkusList = await Sku.find({
      $or: [
        ...(incomingSkuCodes.length ? [{ skuCode: { $in: incomingSkuCodes } }] : []),
        ...(incomingSellerSkus.length ? [{ sellerSkuCode: { $in: incomingSellerSkus } }] : [])
      ]
    }).lean();
    const existingSkuByCode = new Map(existingSkusList.map(k => [k.skuCode, k]));
    const existingSkuBySeller = new Map(existingSkusList.filter(k => k.sellerSkuCode).map(k => [k.sellerSkuCode, k]));
    const affectedOldParentIds = new Set();

    emitProgress(72, `Upserting ${skusList.length} SKUs (without deleting existing SKUs)`);
    const skuOps = skusList.map(k => {
      const existing = existingSkuByCode.get(k.skuCode) || (k.sellerSkuCode ? existingSkuBySeller.get(k.sellerSkuCode) : null);
      const targetStyleRef = (k.styleId && styleIdMap.get(String(k.styleId))) || existing?.styleRef;
      if (existing?.styleRef && targetStyleRef && String(existing.styleRef) !== String(targetStyleRef)) {
        affectedOldParentIds.add(String(existing.styleRef));
      }
      const styleMeta = k.styleId ? styleMetaMap.get(String(k.styleId)) : null;
      const keepSkuCode = (existing?.skuCode && k.skuCode === k.sellerSkuCode && existing.skuCode !== existing.sellerSkuCode)
        ? existing.skuCode
        : k.skuCode;
      const setSku = {
        styleRef: targetStyleRef,
        styleId: k.styleId || existing?.styleId || '',
        styleCode: existing?.styleCode || k.styleCode || '',
        brand: k.brand || existing?.brand || '',
        skuCode: keepSkuCode,
        sourceFile: k.sourceFile,
        sourceType: k.sourceType,
        verificationStatus: existing?.mrp > 0 && !k.mrp ? 'verified' : k.verificationStatus
      };
      if (k.sellerSkuCode) setSku.sellerSkuCode = k.sellerSkuCode;
      else if (existing?.sellerSkuCode) setSku.sellerSkuCode = existing.sellerSkuCode;
      if (k.skuId) setSku.skuId = k.skuId;
      else if (existing?.skuId) setSku.skuId = existing.skuId;
      if (k.van) setSku.van = k.van;
      else if (existing?.van) setSku.van = existing.van;
      if (k.colour && k.colour !== 'UNSPECIFIED') setSku.colour = k.colour;
      else if (existing?.colour) setSku.colour = existing.colour;
      else setSku.colour = k.colour || 'UNSPECIFIED';
      if (k.size && k.size !== 'FREE') setSku.size = k.size;
      else if (existing?.size) setSku.size = existing.size;
      else setSku.size = k.size || 'FREE';
      if (k.mrp > 0) setSku.mrp = k.mrp;
      else if (existing?.mrp > 0) setSku.mrp = existing.mrp;
      setSku.barcodeValue = existing?.barcodeValue || keepSkuCode || k.barcodeValue;
      if (k.barcodeType) setSku.barcodeType = existing?.barcodeType || k.barcodeType;
      const keepImg = (styleMeta?.cloudinaryUrl && uploadedUrlsByStyleId.has(String(k.styleId)))
        ? styleMeta.cloudinaryUrl
        : (String(existing?.imageUrl || '').trim() || String(styleMeta?.cloudinaryUrl || styleMeta?.primaryImage || '').trim());
      if (keepImg) setSku.imageUrl = keepImg;
      setSku.status = k.status || existing?.status || 'Active';

      return {
        updateOne: {
          filter: existing ? { _id: existing._id } : { skuCode: keepSkuCode },
          update: { $set: setSku },
          upsert: !existing
        }
      };
    });
    if (skuOps.length > 0) await Sku.bulkWrite(skuOps, { ordered: false });

    // Recompute exact style aggregates for touched styles + any old parent styles whose SKUs moved
    const touchedStyleIdObjMap = new Map();
    for (const st of touchedStyles) {
      if (st._id) touchedStyleIdObjMap.set(String(st._id), st._id);
    }
    for (const oldIdStr of affectedOldParentIds) {
      if (!touchedStyleIdObjMap.has(oldIdStr) && mongoose.Types.ObjectId.isValid(oldIdStr)) {
        touchedStyleIdObjMap.set(oldIdStr, new mongoose.Types.ObjectId(oldIdStr));
      }
    }
    const touchedStyleObjIds = Array.from(touchedStyleIdObjMap.values());
    if (touchedStyleObjIds.length > 0) {
      const skuAggs = await Sku.aggregate([
        { $match: { styleRef: { $in: touchedStyleObjIds } } },
        {
          $group: {
            _id: '$styleRef',
            colours: { $addToSet: '$colour' },
            sizes: { $addToSet: '$size' },
            sellerSkuCodes: { $addToSet: '$sellerSkuCode' },
            skuIds: { $addToSet: '$skuId' },
            mrpMin: { $min: { $cond: [{ $gt: ['$mrp', 0] }, '$mrp', null] } },
            mrpMax: { $max: '$mrp' },
            skuCount: { $sum: 1 }
          }
        }
      ]);
      const aggOps = skuAggs.map(a => ({
        updateOne: {
          filter: { _id: a._id },
          update: {
            $set: {
              colours: (a.colours || []).filter(c => c && c !== 'UNSPECIFIED').sort(),
              sizes: (a.sizes || []).filter(Boolean).sort(),
              sellerSkuCodes: (a.sellerSkuCodes || []).filter(Boolean),
              skuIds: (a.skuIds || []).filter(Boolean),
              mrpMin: a.mrpMin || 0,
              mrpMax: a.mrpMax || 0,
              skuCount: a.skuCount || 0
            }
          }
        }
      }));
      if (aggOps.length > 0) await ProductStyle.bulkWrite(aggOps, { ordered: false });
    }

    // Upsert ListingSyncItems safely (never reset already-synced status)
    if (myntraParsed.items.length > 0) {
      const syncOps = myntraParsed.items.map(item => ({
        updateOne: {
          filter: { dedupeKey: item.dedupeKey },
          update: {
            $set: {
              styleId: item.styleId,
              sellerSku: item.sellerSku,
              brand: item.brand,
              articleNumber: item.articleNumber,
              colour: item.colour,
              articleType: item.articleType,
              styleName: item.styleName,
              sheetName: item.sheetName,
              sourceRowCount: item.sourceRowCount,
              unmatchedReason: item.unmatchedReason
            },
            $setOnInsert: {
              syncStatus: item.syncStatus
            }
          },
          upsert: true
        }
      }));
      await ListingSyncItem.bulkWrite(syncOps, { ordered: false });
    }

    // Automatic Myntra -> Cloudinary Sync (if credentials configured in backend/.env)
    emitProgress(85, 'Checking Myntra Partner API & Cloudinary synchronization');
    if (isMyntraConfigured()) {
      const pendingItems = await ListingSyncItem.find({ syncStatus: 'pending', styleId: { $ne: '' } }).limit(100);
      for (const item of pendingItems) {
        try {
          await syncSingleListingItem(item);
        } catch (syncErr) {
          item.syncStatus = 'failed';
          item.lastError = syncErr.message;
          await item.save();
          if (syncErr.code === 'MYNTRA_NOT_CONFIGURED') break;
        }
      }
    } else {
      errors.push({
        file: originalFilename,
        reason: 'Myntra Partner API credentials not configured in backend/.env — records marked as Pending Sync',
        severity: 'info'
      });
    }

    // Refresh brand counts
    for (const b of allBrands) {
      const [stCount, skCount, tplCount] = await Promise.all([
        ProductStyle.countDocuments({ brand: b.name }),
        Sku.countDocuments({ brand: b.name }),
        LabelTemplate.countDocuments({ brand: b.name })
      ]);
      await Brand.updateOne({ _id: b._id }, { $set: { styleCount: stCount, skuCount: skCount, templateCount: tplCount } });
    }

    const [totalImagesCount, totalTemplatesCount, missingImagesCount, pendingMyntraCount] = await Promise.all([
      ProductImage.countDocuments({}),
      LabelTemplate.countDocuments({}),
      ProductStyle.countDocuments({ primaryImage: '' }),
      ListingSyncItem.countDocuments({ syncStatus: { $in: ['pending', 'failed'] } })
    ]);

    await ImportJob.updateMany({ isActiveMaster: true }, { $set: { isActiveMaster: false } });

    job.status = 'completed';
    job.isActiveMaster = true;
    job.progressPercent = 100;
    job.currentPhase = 'Master Excel import completed';
    job.completedAt = new Date();
    job.summary = {
      totalFilesProcessed: 1,
      successfulImports: skusList.length,
      failedImports: errors.filter(e => e.severity === 'error').length,
      totalBrands: brandsMap.size,
      totalStyles: stylesMap.size,
      totalSkus: skusList.length,
      totalColours: allColours.size,
      totalSizes: allSizes.size,
      totalImages: totalImagesCount,
      totalLsdxTemplates: totalTemplatesCount,
      duplicateRecords: duplicateCount,
      unmatchedLabels: 0,
      missingImages: missingImagesCount,
      pendingMyntraSync: pendingMyntraCount,
      totalRowsRead: records.length
    };
    job.errors = errors.slice(0, 500);
    await job.save();
    emitProgress(100, 'Master Excel import completed');
    return job;
  } catch (err) {
    job.status = 'failed';
    job.isActiveMaster = false;
    job.currentPhase = `Failed: ${err.message}`;
    job.errors.push({ file: originalFilename, reason: err.message, severity: 'error' });
    await job.save();
    emitProgress(100, `Failed: ${err.message}`);
    throw err;
  }
}

module.exports = { runZipImport, runExcelImport, parseExcelBuffer, normalizeBrandName, inferCategoryAndSubcategory };
