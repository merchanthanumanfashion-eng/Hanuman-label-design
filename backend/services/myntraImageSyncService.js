const XLSX = require('xlsx');
const ProductImage = require('../models/ProductImage');
const ProductStyle = require('../models/ProductStyle');
const ListingSyncItem = require('../models/ListingSyncItem');
const {
  ensureConfigured: ensureCloudinaryConfigured,
  computeFileHash,
  validateImageUpload,
  uploadImageBuffer,
} = require('./cloudinaryService');

const NULL_TOKENS = new Set(['', 'null', 'undefined', 'n/a', 'na', 'none', '-']);

function cleanCell(val) {
  if (val === null || val === undefined) return '';
  const str = String(val).trim();
  if (NULL_TOKENS.has(str.toLowerCase())) return '';
  return str;
}

const COLOUR_MAP = [
  ['BLK', 'BLACK'], ['BLACK', 'BLACK'],
  ['WHT', 'WHITE'], ['WHITE', 'WHITE'],
  ['NVY', 'NAVY'], ['NAVY', 'NAVY'],
  ['BLU', 'BLUE'], ['BLUE', 'BLUE'],
  ['RED', 'RED'],
  ['GRN', 'GREEN'], ['GREEN', 'GREEN'],
  ['OLV', 'OLIVE'], ['OLIVE', 'OLIVE'],
  ['CRM', 'CREAM'], ['CREAM', 'CREAM'],
  ['BEG', 'BEIGE'], ['BEIGE', 'BEIGE'],
  ['GRY', 'GREY'], ['GREY', 'GREY'], ['GRAY', 'GREY'],
  ['BRN', 'BROWN'], ['BROWN', 'BROWN'],
  ['MRN', 'MAROON'], ['MAROON', 'MAROON'],
  ['PNK', 'PINK'], ['PINK', 'PINK'],
  ['YLW', 'YELLOW'], ['YELLOW', 'YELLOW'],
  ['MSTD', 'MUSTARD'], ['MUSTARD', 'MUSTARD'],
  ['ORG', 'ORANGE'], ['ORANGE', 'ORANGE'],
  ['PRP', 'PURPLE'], ['PURPLE', 'PURPLE'],
  ['TEL', 'TEAL'], ['TEAL', 'TEAL'],
  ['CHR', 'CHARCOAL'], ['CHARCOAL', 'CHARCOAL'],
  ['KHK', 'KHAKI'], ['KHAKI', 'KHAKI'],
  ['PEACH', 'PEACH'], ['RUST', 'RUST'], ['WINE', 'WINE'],
  ['MINT', 'MINT'], ['CORAL', 'CORAL'], ['LAVENDER', 'LAVENDER'],
  ['OFFWHITE', 'OFF WHITE'], ['OFF-WHITE', 'OFF WHITE'],
];

function extractColour({ explicitColour, sellerSku, van, styleName }) {
  const direct = cleanCell(explicitColour);
  if (direct) return direct.toUpperCase();

  const sources = [cleanCell(sellerSku), cleanCell(van), cleanCell(styleName)]
    .filter(Boolean)
    .join(' ')
    .toUpperCase();
  if (!sources) return '';

  const tokens = sources.split(/[\s\-_/|,]+/).filter(Boolean);
  for (const [key, normalized] of COLOUR_MAP) {
    if (tokens.includes(key)) return normalized;
  }
  return '';
}

function normalizeHeader(h) {
  return cleanCell(h).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function findHeaderRowIndex(rows) {
  for (let i = 0; i < Math.min(rows.length, 10); i += 1) {
    const normalized = rows[i].map(normalizeHeader);
    if (
      normalized.includes('style id') ||
      normalized.includes('seller sku code') ||
      normalized.includes('sku code') ||
      normalized.includes('brand')
    ) {
      return i;
    }
  }
  return 0;
}

/**
 * Parse a Myntra listing Excel workbook without modifying original data.
 * Strips null/empty rows and null cell tokens, deduplicates by Style ID,
 * and separates records with missing Style IDs.
 */
function parseMyntraListingWorkbook(buffer) {
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const itemMap = new Map();
  let totalRowsRead = 0;
  let skippedNullRows = 0;

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
    if (!rows || rows.length < 2) continue;

    const headerIdx = findHeaderRowIndex(rows);
    const headers = rows[headerIdx].map(normalizeHeader);

    const colIndex = {
      articleType: headers.findIndex((h) => h === 'article type' || h === 'category'),
      brand: headers.findIndex((h) => h === 'brand'),
      styleId: headers.findIndex((h) => h === 'style id' || h === 'styleid'),
      styleName: headers.findIndex((h) => h === 'style name' || h === 'product name'),
      sellerSku: headers.findIndex((h) => h === 'seller sku code' || h === 'seller sku'),
      skuCode: headers.findIndex((h) => h === 'sku code' || h === 'article number' || h === 'article no'),
      colour: headers.findIndex((h) => h === 'colour' || h === 'color'),
      van: headers.findIndex((h) => h === 'van'),
    };

    for (let r = headerIdx + 1; r < rows.length; r += 1) {
      const row = rows[r];
      if (!row || !Array.isArray(row)) {
        skippedNullRows += 1;
        continue;
      }

      const hasAnyValue = row.some((cell) => cleanCell(cell) !== '');
      if (!hasAnyValue) {
        skippedNullRows += 1;
        continue;
      }

      totalRowsRead += 1;
      const styleId = colIndex.styleId >= 0 ? cleanCell(row[colIndex.styleId]) : '';
      const brand = colIndex.brand >= 0 ? cleanCell(row[colIndex.brand]).toUpperCase() : '';
      const sellerSku = colIndex.sellerSku >= 0 ? cleanCell(row[colIndex.sellerSku]) : '';
      const articleNumber = colIndex.skuCode >= 0 ? cleanCell(row[colIndex.skuCode]) : '';
      const articleType = colIndex.articleType >= 0 ? cleanCell(row[colIndex.articleType]) : '';
      const styleName = colIndex.styleName >= 0 ? cleanCell(row[colIndex.styleName]) : '';
      const explicitColour = colIndex.colour >= 0 ? cleanCell(row[colIndex.colour]) : '';
      const van = colIndex.van >= 0 ? cleanCell(row[colIndex.van]) : '';

      // Skip rows that have no product identifiers at all
      if (!styleId && !sellerSku && !articleNumber && !styleName) {
        skippedNullRows += 1;
        continue;
      }

      const colour = extractColour({ explicitColour, sellerSku, van, styleName });
      const dedupeKey = styleId
        ? `STYLE:${styleId}`
        : `MISSING:${brand || 'UNKNOWN'}:${articleNumber || sellerSku || styleName}`;

      if (itemMap.has(dedupeKey)) {
        const existing = itemMap.get(dedupeKey);
        existing.sourceRowCount += 1;
        if (!existing.brand && brand) existing.brand = brand;
        if (!existing.sellerSku && sellerSku) existing.sellerSku = sellerSku;
        if (!existing.articleNumber && articleNumber) existing.articleNumber = articleNumber;
        if (!existing.colour && colour) existing.colour = colour;
        if (!existing.articleType && articleType) existing.articleType = articleType;
        if (!existing.styleName && styleName) existing.styleName = styleName;
      } else {
        itemMap.set(dedupeKey, {
          dedupeKey,
          styleId,
          sellerSku,
          brand: brand || 'UNSPECIFIED',
          articleNumber,
          colour,
          articleType,
          styleName,
          sheetName,
          syncStatus: styleId ? 'pending' : 'missing_style_id',
          unmatchedReason: styleId ? '' : 'Missing Myntra Style ID in listing sheet',
          sourceRowCount: 1,
        });
      }
    }
  }

  return {
    items: Array.from(itemMap.values()),
    totalRowsRead,
    skippedNullRows,
    sheetCount: workbook.SheetNames.length,
  };
}

function getMyntraConfig() {
  const baseUrl = (process.env.MYNTRA_API_BASE_URL || '').trim().replace(/\/+$/, '');
  const accessToken = (process.env.MYNTRA_ACCESS_TOKEN || '').trim();
  const apiKey = (process.env.MYNTRA_API_KEY || '').trim();
  const apiSecret = (process.env.MYNTRA_API_SECRET || '').trim();
  const sellerId = (process.env.MYNTRA_SELLER_ID || '').trim();

  const configured = Boolean(baseUrl && (accessToken || (apiKey && apiSecret)));
  return {
    configured,
    baseUrl,
    accessToken,
    apiKey,
    apiSecret,
    sellerId,
  };
}

function isMyntraConfigured() {
  return getMyntraConfig().configured;
}

async function fetchWithRetry(url, options = {}, maxRetries = 3) {
  let lastError;
  for (let attempt = 1; attempt <= maxRetries; attempt += 1) {
    try {
      const response = await fetch(url, options);
      if (response.status === 429 || response.status >= 500) {
        lastError = new Error(`HTTP ${response.status} ${response.statusText}`);
        if (attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt - 1)));
          continue;
        }
      }
      return response;
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt - 1)));
      }
    }
  }
  throw lastError || new Error('Request failed after retries');
}

function extractImageUrlsFromPayload(payload) {
  if (!payload || typeof payload !== 'object') return [];
  const data = payload.data || payload.product || payload.style || payload;
  const rawList =
    data.images ||
    data.styleImages ||
    data.media ||
    data.imageUrls ||
    [];

  if (!Array.isArray(rawList)) return [];

  const urls = [];
  for (const entry of rawList) {
    if (typeof entry === 'string' && entry.startsWith('http')) {
      urls.push(entry);
    } else if (entry && typeof entry === 'object') {
      const candidate = entry.src || entry.url || entry.imageURL || entry.secure_url || entry.href;
      if (typeof candidate === 'string' && candidate.startsWith('http')) {
        urls.push(candidate);
      }
    }
  }
  // Preserve order and deduplicate URLs
  return Array.from(new Set(urls));
}

function verifyProductMapping(item, payload) {
  const data = payload?.data || payload?.product || payload?.style || payload || {};
  const returnedStyleId = cleanCell(data.styleId || data.style_id || data.id);
  if (!returnedStyleId) {
    return { valid: false, reason: 'Myntra API response did not include a styleId for verification' };
  }
  if (String(returnedStyleId) !== String(item.styleId)) {
    return {
      valid: false,
      reason: `Style ID mismatch: expected ${item.styleId}, got ${returnedStyleId}`,
    };
  }
  return { valid: true };
}

/**
 * Fetch all product image URLs for a Style ID from the authorized Myntra Partner API.
 */
async function fetchMyntraProductImages(item) {
  const cfg = getMyntraConfig();
  if (!cfg.configured) {
    const err = new Error(
      'Myntra Partner API credentials are not configured in backend/.env (MYNTRA_API_BASE_URL and MYNTRA_ACCESS_TOKEN or MYNTRA_API_KEY/MYNTRA_API_SECRET).'
    );
    err.code = 'MYNTRA_NOT_CONFIGURED';
    throw err;
  }

  const headers = {
    Accept: 'application/json',
  };
  if (cfg.accessToken) {
    headers.Authorization = `Bearer ${cfg.accessToken}`;
  }
  if (cfg.apiKey) headers['x-api-key'] = cfg.apiKey;
  if (cfg.apiSecret) headers['x-api-secret'] = cfg.apiSecret;
  if (cfg.sellerId) headers['x-seller-id'] = cfg.sellerId;

  const endpoint = `${cfg.baseUrl}/products/${encodeURIComponent(item.styleId)}`;
  const response = await fetchWithRetry(endpoint, { method: 'GET', headers }, 3);

  if (!response.ok) {
    const bodyText = await response.text().catch(() => '');
    throw new Error(`Myntra API error (${response.status}): ${bodyText.slice(0, 200) || response.statusText}`);
  }

  const payload = await response.json();
  const mapping = verifyProductMapping(item, payload);
  if (!mapping.valid) {
    const err = new Error(mapping.reason);
    err.code = 'MAPPING_MISMATCH';
    throw err;
  }

  const urls = extractImageUrlsFromPayload(payload);
  if (urls.length === 0) {
    const err = new Error(`No images returned by Myntra Partner API for Style ID ${item.styleId}`);
    err.code = 'NO_IMAGES';
    throw err;
  }

  return urls;
}

async function downloadImageBufferWithRetry(imageUrl) {
  const response = await fetchWithRetry(imageUrl, { method: 'GET' }, 3);
  if (!response.ok) {
    throw new Error(`Failed to download image (${response.status}): ${imageUrl}`);
  }
  const contentType = (response.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
  const arrayBuf = await response.arrayBuffer();
  return {
    buffer: Buffer.from(arrayBuf),
    mimeType: contentType,
  };
}

/**
 * Sync all images for one ListingSyncItem from Myntra -> Cloudinary -> MongoDB.
 */
async function syncSingleListingItem(itemDoc, { forceRefresh = false } = {}) {
  if (!itemDoc.styleId) {
    itemDoc.syncStatus = 'missing_style_id';
    itemDoc.unmatchedReason = 'Missing Myntra Style ID';
    itemDoc.lastError = 'Missing Myntra Style ID';
    await itemDoc.save();
    return { status: 'missing_style_id', imageCount: 0, error: 'Missing Myntra Style ID' };
  }

  if (!ensureCloudinaryConfigured()) {
    throw new Error('Cloudinary is not configured in backend/.env');
  }

  const urls = await fetchMyntraProductImages(itemDoc);
  const savedUrls = [];

  for (let idx = 0; idx < urls.length; idx += 1) {
    const imageUrl = urls[idx];
    const { buffer, mimeType } = await downloadImageBufferWithRetry(imageUrl);
    const validation = validateImageUpload({ mimetype: mimeType, size: buffer.length });
    if (!validation.valid) {
      throw new Error(validation.error);
    }

    const fileHash = computeFileHash(buffer);
    const existing = await ProductImage.findOne({ styleId: itemDoc.styleId, fileHash });
    if (existing && !forceRefresh && existing.cloudinaryUrl) {
      savedUrls.push(existing.cloudinaryUrl);
      continue;
    }

    const ext = mimeType.split('/')[1] || 'jpg';
    const filename = `${itemDoc.styleId}_${idx + 1}.${ext}`;
    const uploaded = await uploadImageBuffer(buffer, {
      brand: itemDoc.brand || 'UNSPECIFIED',
      styleId: itemDoc.styleId,
      styleCode: itemDoc.articleNumber || itemDoc.sellerSku || itemDoc.styleId,
      originalFilename: filename,
      overwrite: forceRefresh,
    });

    if (existing) {
      existing.cloudinaryUrl = uploaded.cloudinaryUrl;
      existing.cloudinaryPublicId = uploaded.cloudinaryPublicId;
      existing.cloudinaryFolder = uploaded.cloudinaryFolder;
      existing.urlPath = uploaded.cloudinaryUrl;
      existing.thumbnailUrl = uploaded.thumbnailUrl;
      existing.width = uploaded.width;
      existing.height = uploaded.height;
      existing.sizeBytes = uploaded.sizeBytes;
      existing.isPrimary = idx === 0;
      await existing.save();
    } else {
      await ProductImage.create({
        filename,
        originalFilename: filename,
        storedPath: uploaded.cloudinaryPublicId,
        thumbnailPath: uploaded.thumbnailUrl,
        urlPath: uploaded.cloudinaryUrl,
        thumbnailUrl: uploaded.thumbnailUrl,
        cloudinaryUrl: uploaded.cloudinaryUrl,
        cloudinaryPublicId: uploaded.cloudinaryPublicId,
        cloudinaryFolder: uploaded.cloudinaryFolder,
        fileHash,
        isPrimary: idx === 0,
        mimeType,
        width: uploaded.width,
        height: uploaded.height,
        sizeBytes: uploaded.sizeBytes,
        brand: itemDoc.brand || 'UNSPECIFIED',
        styleId: itemDoc.styleId,
        styleCode: itemDoc.articleNumber || itemDoc.sellerSku || itemDoc.styleId,
        colour: itemDoc.colour || 'UNSPECIFIED',
        imageSource: 'myntra_sync',
        verificationStatus: 'verified',
      });
    }

    savedUrls.push(uploaded.cloudinaryUrl);
  }

  // Update matching ProductStyle if present in MongoDB
  if (savedUrls.length > 0) {
    await ProductStyle.updateMany(
      {
        $or: [
          { styleId: itemDoc.styleId },
          ...(itemDoc.articleNumber ? [{ styleCode: itemDoc.articleNumber }] : []),
        ],
      },
      {
        $set: {
          primaryImage: savedUrls[0],
          images: savedUrls,
        },
      }
    );
  }

  itemDoc.syncStatus = 'synced';
  itemDoc.imageCount = savedUrls.length;
  itemDoc.cloudinaryUrls = savedUrls;
  itemDoc.lastError = '';
  itemDoc.unmatchedReason = '';
  itemDoc.lastSyncedAt = new Date();
  await itemDoc.save();

  return { status: 'synced', imageCount: savedUrls.length, cloudinaryUrls: savedUrls };
}

module.exports = {
  parseMyntraListingWorkbook,
  isMyntraConfigured,
  fetchMyntraProductImages,
  syncSingleListingItem,
};
