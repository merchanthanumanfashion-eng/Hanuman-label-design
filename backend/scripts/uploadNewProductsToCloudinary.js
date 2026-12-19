require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const fs = require('fs');
const path = require('path');
const { v2: cloudinary } = require('cloudinary');

const DATA_PATH = path.resolve(__dirname, '../data/new_added_without_SNG.json');
const MAP_PATH = path.resolve(__dirname, '../data/cloudinary_upload_map.json');

const CONCURRENCY = 4;
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 1200;

function configureCloudinary() {
  const cloudName = String(process.env.CLOUDINARY_CLOUD_NAME || '').trim().replace(/^["']|["']$/g, '');
  const apiKey = String(process.env.CLOUDINARY_API_KEY || '').trim().replace(/^["']|["']$/g, '');
  const apiSecret = String(process.env.CLOUDINARY_API_SECRET || '').trim().replace(/^["']|["']$/g, '');
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error('Missing Cloudinary environment variables in backend/.env');
  }
  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function loadMap() {
  if (!fs.existsSync(MAP_PATH)) return {};
  try {
    return JSON.parse(fs.readFileSync(MAP_PATH, 'utf8'));
  } catch {
    return {};
  }
}

function saveMap(map) {
  const dir = path.dirname(MAP_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(MAP_PATH, JSON.stringify(map, null, 2), 'utf8');
}

function uploadBufferToCloudinary(buffer, options) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(options, (err, res) => {
      if (err) return reject(err);
      resolve(res);
    });
    stream.end(buffer);
  });
}

async function checkExistingResource(publicId) {
  try {
    const res = await cloudinary.api.resource(publicId, { resource_type: 'image' });
    if (res && res.secure_url && res.secure_url.startsWith('https://')) {
      return res;
    }
    return null;
  } catch (err) {
    if (err && (err.http_code === 404 || err.error?.http_code === 404)) {
      return null;
    }
    // Non-404 lookup failure: proceed to upload (overwrite: false protects against duplicates)
    return null;
  }
}

async function uploadWithFallback(imageUrl, options) {
  try {
    return await cloudinary.uploader.upload(imageUrl, options);
  } catch (directErr) {
    const resp = await fetch(imageUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
      }
    });
    if (!resp.ok) {
      throw new Error(`Direct upload failed (${directErr?.message || directErr}); download failed (HTTP ${resp.status})`);
    }
    const buffer = Buffer.from(await resp.arrayBuffer());
    return await uploadBufferToCloudinary(buffer, options);
  }
}

async function uploadWithRetry(imageUrl, options) {
  let lastErr;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await uploadWithFallback(imageUrl, options);
    } catch (err) {
      lastErr = err;
      if (attempt < MAX_RETRIES) {
        await sleep(RETRY_DELAY_MS * attempt);
      }
    }
  }
  throw lastErr;
}

function getArgValue(prefix) {
  const found = process.argv.find((a) => a.startsWith(prefix));
  return found ? found.slice(prefix.length).trim() : '';
}

async function main() {
  configureCloudinary();
  const data = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
  const onlyStyleId = getArgValue('--style=');

  const targetStyles = onlyStyleId
    ? data.styles.filter((s) => String(s.styleId) === onlyStyleId)
    : data.styles;

  if (targetStyles.length === 0) {
    throw new Error(onlyStyleId ? `Style ID not found: ${onlyStyleId}` : 'No styles found in data file');
  }

  const uploadMap = loadMap();
  const tasks = [];
  for (const style of targetStyles) {
    const styleId = String(style.styleId).trim();
    const urls = (style.images || []).map((u) => String(u || '').trim()).filter(Boolean);
    for (let i = 0; i < urls.length; i++) {
      tasks.push({
        styleId,
        brand: style.brand,
        imageNumber: i + 1,
        sourceUrl: urls[i],
        publicId: `products/${styleId}/${i + 1}`
      });
    }
  }

  console.log(`Starting Cloudinary upload for ${targetStyles.length} style(s), ${tasks.length} image(s)...`);

  let uploaded = 0;
  let skipped = 0;
  let failed = 0;
  const failedItems = [];
  let cursor = 0;

  async function worker() {
    while (true) {
      const idx = cursor++;
      if (idx >= tasks.length) break;
      const task = tasks[idx];
      const existingEntry = uploadMap[task.styleId]?.[String(task.imageNumber)];

      if (existingEntry && existingEntry.cloudinaryUrl?.startsWith('https://') && existingEntry.sourceUrl === task.sourceUrl) {
        skipped++;
        console.log(`[Skipped] ${task.publicId} (already saved in map)`);
        continue;
      }

      const existingRemote = await checkExistingResource(task.publicId);
      if (existingRemote) {
        uploadMap[task.styleId] = uploadMap[task.styleId] || {};
        uploadMap[task.styleId][String(task.imageNumber)] = {
          sourceUrl: task.sourceUrl,
          cloudinaryUrl: existingRemote.secure_url,
          cloudinaryPublicId: existingRemote.public_id,
          width: existingRemote.width || 0,
          height: existingRemote.height || 0,
          sizeBytes: existingRemote.bytes || 0,
          format: existingRemote.format || ''
        };
        saveMap(uploadMap);
        skipped++;
        console.log(`[Skipped] ${task.publicId} (already on Cloudinary)`);
        continue;
      }

      const options = {
        public_id: task.publicId,
        overwrite: false,
        unique_filename: false,
        resource_type: 'image'
      };

      try {
        const res = await uploadWithRetry(task.sourceUrl, options);
        uploadMap[task.styleId] = uploadMap[task.styleId] || {};
        uploadMap[task.styleId][String(task.imageNumber)] = {
          sourceUrl: task.sourceUrl,
          cloudinaryUrl: res.secure_url,
          cloudinaryPublicId: res.public_id,
          width: res.width || 0,
          height: res.height || 0,
          sizeBytes: res.bytes || 0,
          format: res.format || ''
        };
        saveMap(uploadMap);
        uploaded++;
        console.log(`[Uploaded ${uploaded + skipped}/${tasks.length}] ${task.publicId}`);
      } catch (err) {
        failed++;
        const msg = err?.message || String(err);
        failedItems.push({ styleId: task.styleId, imageNumber: task.imageNumber, error: msg });
        console.error(`[Failed] ${task.publicId}: ${msg}`);
      }
    }
  }

  const workers = Array.from({ length: Math.min(CONCURRENCY, Math.max(1, tasks.length)) }, () => worker());
  await Promise.all(workers);

  const failedStyleIds = [...new Set(failedItems.map((f) => f.styleId))];
  console.log('\n=== Cloudinary Upload Summary ===');
  console.log(`Styles processed: ${targetStyles.length}`);
  console.log(`Total images:     ${tasks.length}`);
  console.log(`Uploaded:         ${uploaded}`);
  console.log(`Skipped:          ${skipped}`);
  console.log(`Failed:           ${failed}`);
  console.log(`Failed style IDs: ${failedStyleIds.length > 0 ? failedStyleIds.join(', ') : 'None'}`);
  if (failedItems.length > 0) {
    console.log('Failed details:', JSON.stringify(failedItems, null, 2));
  }
}

main().catch((err) => {
  console.error('[Fatal]', err.message);
  process.exit(1);
});
