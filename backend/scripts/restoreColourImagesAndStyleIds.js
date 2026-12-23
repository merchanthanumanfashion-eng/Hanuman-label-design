require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const fs = require('fs');
const path = require('path');
const { connectDB, disconnectDB } = require('../config/db');
const ProductStyle = require('../models/ProductStyle');
const Sku = require('../models/Sku');
const ProductImage = require('../models/ProductImage');

const DEC11_STYLES_PATH = path.resolve(__dirname, '../../backups/2026-12-11_1796977481029/ProductStyle.json');
const DEC11_SKUS_PATH = path.resolve(__dirname, '../../backups/2026-12-11_1796977481029/Sku.json');
const NEW_DATA_PATH = path.resolve(__dirname, '../data/new_added_without_SNG.json');

async function main() {
  if (!fs.existsSync(DEC11_STYLES_PATH) || !fs.existsSync(DEC11_SKUS_PATH)) {
    throw new Error('Dec 11 backup files not found in backups/2026-12-11_1796977481029/');
  }

  await connectDB();

  const dec11Styles = JSON.parse(fs.readFileSync(DEC11_STYLES_PATH, 'utf8'));
  const dec11Skus = JSON.parse(fs.readFileSync(DEC11_SKUS_PATH, 'utf8'));
  const newData = fs.existsSync(NEW_DATA_PATH) ? JSON.parse(fs.readFileSync(NEW_DATA_PATH, 'utf8')) : { styles: [] };
  const newSkuCodes = new Set(newData.styles.flatMap((s) => s.skus.map((k) => String(k.skuCode).trim())));

  // Index ProductImage by styleId -> best URL (prefer Cloudinary)
  const allImgs = await ProductImage.find({ styleId: { $ne: '' } }).sort({ isPrimary: -1, createdAt: 1 }).lean();
  const imgByStyleId = new Map();
  const pubIdByStyleId = new Map();
  const myntraToCloud = new Map();

  for (const im of allImgs) {
    const sid = String(im.styleId).trim();
    const url = String(im.cloudinaryUrl || im.urlPath || '').trim();
    if (im.urlPath && im.cloudinaryUrl && im.urlPath.includes('myntassets.com')) {
      myntraToCloud.set(im.urlPath.trim(), im.cloudinaryUrl.trim());
    }
    if (!sid || !url) continue;
    if (!imgByStyleId.has(sid)) {
      imgByStyleId.set(sid, url);
      if (im.cloudinaryPublicId) pubIdByStyleId.set(sid, im.cloudinaryPublicId);
    } else if (im.cloudinaryUrl && !imgByStyleId.get(sid).includes('res.cloudinary.com')) {
      imgByStyleId.set(sid, im.cloudinaryUrl);
      if (im.cloudinaryPublicId) pubIdByStyleId.set(sid, im.cloudinaryPublicId);
    }
  }

  // Map skuCode -> real unambiguous per-colour styleId from Dec 11 backup
  const backupStyleIdsBySku = new Map();
  for (const k of dec11Skus) {
    const code = String(k.skuCode || '').trim();
    const sid = String(k.styleId || '').trim();
    if (!code || !sid || !/^\d+$/.test(sid)) continue;
    if (!backupStyleIdsBySku.has(code)) backupStyleIdsBySku.set(code, new Set());
    backupStyleIdsBySku.get(code).add(sid);
  }
  const dec11StyleById = new Map(dec11Styles.map((s) => [String(s.styleId).trim(), s]));

  const allStyles = await ProductStyle.find({}).lean();
  const styleOps = [];
  const skuOps = [];
  let stylesUpdated = 0;
  let coloursMapped = 0;
  let skusImageUpdated = 0;
  let skusStyleIdUpdated = 0;
  let multiColourReady = 0;

  for (const st of allStyles) {
    const skus = await Sku.find({ styleRef: st._id }).select('_id skuCode colour imageUrl styleId').lean();
    const colourImages = { ...(st.colourImages || {}) };
    const existingCount = Object.keys(colourImages).length;
    const dec11St = dec11StyleById.get(String(st.styleId).trim());

    for (const k of skus) {
      const code = String(k.skuCode || '').trim();
      const col = String(k.colour || '').trim().toUpperCase();
      const backupSet = !newSkuCodes.has(code) ? backupStyleIdsBySku.get(code) : null;
      const realSid = (backupSet && backupSet.size === 1) ? [...backupSet][0] : String(k.styleId || st.styleId || '').trim();

      const skuSet = {};
      if (!newSkuCodes.has(code) && realSid && String(k.styleId || '').trim() !== realSid) {
        skuSet.styleId = realSid;
        skusStyleIdUpdated++;
      }

      if (col && col !== 'UNSPECIFIED') {
        let resolvedUrl = imgByStyleId.get(realSid) || '';
        if (!resolvedUrl && dec11St?.colourImages && dec11St.colourImages[col]) {
          const oldUrl = String(dec11St.colourImages[col]).trim();
          resolvedUrl = myntraToCloud.get(oldUrl) || oldUrl;
        }
        if (resolvedUrl) {
          if (!colourImages[col] || (!String(colourImages[col]).includes('res.cloudinary.com') && resolvedUrl.includes('res.cloudinary.com'))) {
            colourImages[col] = resolvedUrl;
            coloursMapped++;
          }
          if (k.imageUrl !== resolvedUrl && (!k.imageUrl || (!k.imageUrl.includes('res.cloudinary.com') && resolvedUrl.includes('res.cloudinary.com')))) {
            skuSet.imageUrl = resolvedUrl;
            skusImageUpdated++;
          }
        }
      }

      if (Object.keys(skuSet).length > 0) {
        skuOps.push({
          updateOne: {
            filter: { _id: k._id },
            update: { $set: skuSet }
          }
        });
      }
    }

    const newCount = Object.keys(colourImages).length;
    if (newCount > 1) multiColourReady++;

    const setFields = {};
    if (newCount > 0 && newCount >= existingCount) setFields.colourImages = colourImages;
    const cloudFromPrimary = (st.primaryImage || '').includes('res.cloudinary.com') ? st.primaryImage : '';
    const cloudFromImg = imgByStyleId.get(String(st.styleId).trim()) || '';
    if (!st.cloudinaryUrl && (cloudFromPrimary || cloudFromImg)) setFields.cloudinaryUrl = cloudFromPrimary || cloudFromImg;
    if (!st.cloudinaryPublicId && pubIdByStyleId.get(String(st.styleId).trim())) setFields.cloudinaryPublicId = pubIdByStyleId.get(String(st.styleId).trim());
    if (!st.hasImage && (setFields.cloudinaryUrl || st.cloudinaryUrl || st.primaryImage)) setFields.hasImage = true;
    if (!st.myntraPage && /^\d+$/.test(String(st.styleId || '').trim())) setFields.myntraPage = `https://www.myntra.com/${String(st.styleId).trim()}`;

    if (Object.keys(setFields).length > 0) {
      styleOps.push({
        updateOne: {
          filter: { _id: st._id },
          update: { $set: setFields }
        }
      });
      stylesUpdated++;
    }
  }

  for (let i = 0; i < styleOps.length; i += 200) {
    await ProductStyle.bulkWrite(styleOps.slice(i, i + 200), { ordered: false });
  }
  for (let i = 0; i < skuOps.length; i += 500) {
    await Sku.bulkWrite(skuOps.slice(i, i + 500), { ordered: false });
  }

  // Verify RDST-BK-FNC (46851982)
  const fnc = await ProductStyle.findOne({ styleId: '46851982' }).select('styleId colourImages cloudinaryUrl hasImage myntraPage').lean();
  const fncSkus = fnc ? await Sku.find({ styleRef: fnc._id }).select('colour styleId imageUrl').lean() : [];
  const fncMap = {};
  for (const k of fncSkus) if (!fncMap[k.colour]) fncMap[k.colour] = { styleId: k.styleId, hasCloudImg: (k.imageUrl || '').includes('res.cloudinary.com') };

  console.log(JSON.stringify({
    totalStyles: allStyles.length,
    stylesUpdated,
    coloursMapped,
    skusImageUpdated,
    skusStyleIdUpdated,
    multiColourReady,
    fncDistinctColourPhotos: new Set(Object.values(fnc?.colourImages || {})).size,
    fncByColour: fncMap
  }, null, 2));

  await disconnectDB();
}

main().catch((err) => {
  console.error('[Fatal]', err.message);
  process.exit(1);
});
