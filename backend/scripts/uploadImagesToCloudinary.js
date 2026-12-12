require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const fs = require('fs');
const path = require('path');
const { v2: cloudinary } = require('cloudinary');
const { connectDB, disconnectDB } = require('../config/db');
const ProductStyle = require('../models/ProductStyle');
const ProductImage = require('../models/ProductImage');

const CONCURRENCY = 5;
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 1000;
const REPORT_PATH = path.resolve(__dirname, '../../reports/cloudinary-upload-report.csv');

function configureCloudinary() {
  if (process.env.CLOUDINARY_URL) {
    cloudinary.config({ secure: true });
    return;
  }
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error('Missing Cloudinary credentials in backend/.env');
  }
  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true
  });
}

function slugBrand(brand) {
  return String(brand || 'unknown')
    .trim()
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/\s+/g, '-');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function csvEscape(val) {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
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
      throw new Error(`Direct upload failed (${directErr.message}); fetch failed (${resp.status})`);
    }
    const buf = Buffer.from(await resp.arrayBuffer());
    return await uploadBufferToCloudinary(buf, options);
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
        await sleep(RETRY_DELAY_MS);
      }
    }
  }
  throw lastErr;
}

function parseLimitArg() {
  const arg = process.argv.find((a) => a.startsWith('--limit='));
  if (!arg) return 0;
  const n = Number(arg.split('=')[1]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

async function main() {
  configureCloudinary();
  await connectDB();

  const limit = parseLimitArg();
  const styles = await ProductStyle.find({})
    .select('_id styleId brand primaryImage cloudinaryUrl cloudinaryPublicId hasImage')
    .sort({ styleId: 1 })
    .lean();

  let uploaded = 0;
  let alreadyDone = 0;
  let skippedNoImage = 0;
  let failed = 0;

  const reportRows = [];
  const queue = [];

  for (const st of styles) {
    const styleId = String(st.styleId || '').trim();
    const myntraUrl = String(st.primaryImage || '').trim();

    if (st.cloudinaryUrl && st.cloudinaryUrl.startsWith('https://')) {
      alreadyDone++;
      reportRows.push({ styleId, brand: st.brand, status: 'skipped', cloudinaryUrl: st.cloudinaryUrl, error: 'already_uploaded' });
      continue;
    }

    if (!myntraUrl || !myntraUrl.startsWith('https://') || st.hasImage === false) {
      skippedNoImage++;
      reportRows.push({ styleId, brand: st.brand, status: 'skipped', cloudinaryUrl: '', error: 'no_image' });
      continue;
    }

    queue.push(st);
  }

  const workItems = limit > 0 ? queue.slice(0, limit) : queue;
  let cursor = 0;

  async function worker() {
    while (true) {
      const idx = cursor++;
      if (idx >= workItems.length) break;
      const st = workItems[idx];
      const styleId = String(st.styleId || '').trim();
      const folder = `hanuman-fashion/${slugBrand(st.brand)}`;
      const options = {
        folder,
        public_id: styleId,
        overwrite: false,
        resource_type: 'image'
      };

      try {
        const res = await uploadWithRetry(st.primaryImage, options);
        const secureUrl = res.secure_url;
        const publicId = res.public_id;

        await ProductStyle.updateOne(
          { _id: st._id },
          { $set: { cloudinaryUrl: secureUrl, cloudinaryPublicId: publicId } }
        );
        await ProductImage.updateMany(
          { styleId },
          { $set: { cloudinaryUrl: secureUrl, cloudinaryPublicId: publicId } }
        );

        uploaded++;
        reportRows.push({ styleId, brand: st.brand, status: 'uploaded', cloudinaryUrl: secureUrl, error: '' });
        console.log(`[Uploaded ${uploaded}/${workItems.length}] ${styleId} (${st.brand}) -> ${secureUrl}`);
      } catch (err) {
        failed++;
        const msg = err?.message || String(err);
        reportRows.push({ styleId, brand: st.brand, status: 'failed', cloudinaryUrl: '', error: msg });
        console.error(`[Failed] ${styleId} (${st.brand}): ${msg}`);
      }
    }
  }

  const workers = Array.from({ length: Math.min(CONCURRENCY, Math.max(1, workItems.length)) }, () => worker());
  await Promise.all(workers);

  const reportsDir = path.dirname(REPORT_PATH);
  if (!fs.existsSync(reportsDir)) fs.mkdirSync(reportsDir, { recursive: true });
  const csvLines = [
    ['style id', 'brand', 'status', 'cloudinaryUrl', 'error'].join(','),
    ...reportRows.map((r) => [
      csvEscape(r.styleId),
      csvEscape(r.brand),
      csvEscape(r.status),
      csvEscape(r.cloudinaryUrl),
      csvEscape(r.error)
    ].join(','))
  ];
  fs.writeFileSync(REPORT_PATH, csvLines.join('\n'), 'utf8');

  console.log('\n=== Cloudinary Upload Summary ===');
  console.log(`Total styles:     ${styles.length}`);
  console.log(`Processed (run):  ${workItems.length}${limit > 0 ? ` (limited to ${limit})` : ''}`);
  console.log(`Uploaded:         ${uploaded}`);
  console.log(`Already done:     ${alreadyDone}`);
  console.log(`Skipped (no img): ${skippedNoImage}`);
  console.log(`Failed:           ${failed}`);
  console.log(`Report saved:     "${REPORT_PATH}"`);

  await disconnectDB();
}

main().catch((err) => {
  console.error('[Cloudinary] Fatal error:', err.message);
  process.exit(1);
});
