require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const fs = require('fs');
const path = require('path');
const { connectDB, disconnectDB } = require('../config/db');
const Brand = require('../models/Brand');
const ProductStyle = require('../models/ProductStyle');
const Sku = require('../models/Sku');
const ProductImage = require('../models/ProductImage');

const DATA_PATH = path.resolve(__dirname, '../data/new_added_without_SNG.json');
const MAP_PATH = path.resolve(__dirname, '../data/cloudinary_upload_map.json');

const BRAND_ALIAS = {
  'ROUGH&READY': 'ROUGH & READY'
};

function buildOptimizedThumb(url) {
  if (!url || !url.includes('res.cloudinary.com') || !url.includes('/upload/')) return url;
  if (url.includes('/upload/f_auto,q_auto')) return url;
  return url.replace('/upload/', '/upload/f_auto,q_auto,w_480,h_600,c_fill/');
}

function parseStyleCodeAndColour(sellerSkuCode) {
  const parts = String(sellerSkuCode || '').trim().split('-').filter(Boolean);
  if (parts.length >= 3) {
    return {
      styleCode: parts.slice(0, -2).join('-').toUpperCase(),
      colour: parts[parts.length - 2].toUpperCase()
    };
  }
  if (parts.length === 2) {
    return {
      styleCode: parts[0].toUpperCase(),
      colour: 'UNSPECIFIED'
    };
  }
  return {
    styleCode: String(sellerSkuCode || '').toUpperCase(),
    colour: 'UNSPECIFIED'
  };
}

function sortSizes(sizes) {
  const order = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', '3XL', '26', '28', '30', '32', '34', '36', '38', '40', '42', '44', '46', 'FREE'];
  return [...new Set(sizes)].sort((a, b) => {
    const ia = order.indexOf(String(a).toUpperCase());
    const ib = order.indexOf(String(b).toUpperCase());
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return String(a).localeCompare(String(b));
  });
}

async function resolveBrand(rawBrand) {
  const upper = String(rawBrand || '').trim().toUpperCase();
  const canonical = BRAND_ALIAS[upper] || upper;
  let brand = await Brand.findOne({ name: canonical });
  if (!brand) {
    const slug = canonical.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    brand = await Brand.create({
      brandId: slug.toUpperCase(),
      name: canonical,
      slug,
      status: 'Active'
    });
    console.log(`[Brand Created] ${canonical}`);
  }
  return brand;
}

async function refreshStyleAggregates(styleIdObj) {
  const skus = await Sku.find({ styleRef: styleIdObj }).lean();
  const sizes = sortSizes(skus.map((k) => k.size).filter(Boolean));
  const colours = [...new Set(skus.map((k) => k.colour).filter((c) => c && c !== 'UNSPECIFIED'))].sort();
  const sellerSkuCodes = [...new Set(skus.map((k) => k.sellerSkuCode).filter(Boolean))];
  const skuIds = [...new Set(skus.map((k) => k.skuId).filter(Boolean))];
  const mrps = skus.map((k) => Number(k.mrp) || 0).filter((m) => m > 0);
  await ProductStyle.updateOne(
    { _id: styleIdObj },
    {
      $set: {
        sizes,
        colours,
        sellerSkuCodes,
        skuIds,
        mrpMin: mrps.length ? Math.min(...mrps) : 0,
        mrpMax: mrps.length ? Math.max(...mrps) : 0,
        skuCount: skus.length
      }
    }
  );
}

async function main() {
  if (!fs.existsSync(MAP_PATH)) {
    throw new Error(`Missing upload map at ${MAP_PATH}. Run uploadNewProductsToCloudinary.js first.`);
  }

  const data = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
  const uploadMap = JSON.parse(fs.readFileSync(MAP_PATH, 'utf8'));

  await connectDB();

  let stylesCreated = 0;
  let stylesUpdated = 0;
  let skusUpserted = 0;
  let imagesUpserted = 0;
  const affectedOldParentIds = new Set();
  const missingImageStyles = [];

  for (const rawStyle of data.styles) {
    const styleId = String(rawStyle.styleId).trim();
    const imgEntriesObj = uploadMap[styleId] || {};
    const imgNumbers = Object.keys(imgEntriesObj)
      .map((n) => Number(n))
      .filter((n) => Number.isFinite(n))
      .sort((a, b) => a - b);

    const expectedCount = (rawStyle.images || []).filter(Boolean).length;
    const uploadedEntries = imgNumbers
      .map((n) => ({ num: n, ...imgEntriesObj[String(n)] }))
      .filter((e) => e.cloudinaryUrl && e.cloudinaryUrl.startsWith('https://'));

    if (uploadedEntries.length < expectedCount) {
      missingImageStyles.push(`${styleId} (${uploadedEntries.length}/${expectedCount})`);
    }

    const brandDoc = await resolveBrand(rawStyle.brand);
    const brandName = brandDoc.name;

    const mainEntry = uploadedEntries.find((e) => e.num === 1) || uploadedEntries[0] || null;
    const allCloudinaryUrls = uploadedEntries.map((e) => e.cloudinaryUrl);

    // Derive styleCode & primary colour from existing SKUs if present, else sellerSkuCode
    const incomingSkuCodes = rawStyle.skus.map((k) => String(k.skuCode).trim());
    const existingSkus = await Sku.find({ skuCode: { $in: incomingSkuCodes } }).lean();
    const existingSkuByCode = new Map(existingSkus.map((k) => [k.skuCode, k]));

    const firstSku = rawStyle.skus[0];
    const existingFirst = existingSkuByCode.get(firstSku.skuCode);
    const parsedFirst = parseStyleCodeAndColour(firstSku.sellerSkuCode);
    const styleCode = (existingFirst?.styleCode || parsedFirst.styleCode || styleId).trim().toUpperCase();
    const primaryColour = (existingFirst?.colour || parsedFirst.colour || 'UNSPECIFIED').trim().toUpperCase();

    const articleType = String(rawStyle.articleType || 'Unclassified').trim();
    const category = articleType;
    const subcategory = /trouser/i.test(articleType) ? 'Casual Trousers' : /shirt/i.test(articleType) ? 'Casual Shirts' : '';

    const colourImages = {};
    if (mainEntry && primaryColour && primaryColour !== 'UNSPECIFIED') {
      colourImages[primaryColour] = mainEntry.cloudinaryUrl;
    }

    const existingStyle = await ProductStyle.findOne({ styleId });
    const stylePayload = {
      styleId,
      styleCode,
      styleName: String(rawStyle.styleName || existingStyle?.styleName || styleCode).trim(),
      brand: brandName,
      brandRef: brandDoc._id,
      articleType,
      category,
      subcategory,
      primaryImage: mainEntry ? mainEntry.cloudinaryUrl : (existingStyle?.primaryImage || ''),
      cloudinaryUrl: mainEntry ? mainEntry.cloudinaryUrl : (existingStyle?.cloudinaryUrl || ''),
      cloudinaryPublicId: mainEntry ? mainEntry.cloudinaryPublicId : (existingStyle?.cloudinaryPublicId || ''),
      images: allCloudinaryUrls.length > 0 ? allCloudinaryUrls : (existingStyle?.images || []),
      colourImages: Object.keys(colourImages).length > 0 ? colourImages : (existingStyle?.colourImages || {}),
      hasImage: Boolean(mainEntry || existingStyle?.hasImage || existingStyle?.cloudinaryUrl || existingStyle?.primaryImage),
      myntraPage: String(existingStyle?.myntraPage || '').trim() || `https://www.myntra.com/${styleId}`,
      status: 'Active',
      verificationStatus: 'verified',
      sourceType: 'excel',
      cataloguedDate: String(rawStyle.cataloguedDate || existingStyle?.cataloguedDate || '').trim()
    };
    if (existingStyle?.sheet) stylePayload.sheet = existingStyle.sheet;
    if (Array.isArray(existingStyle?.allSheets) && existingStyle.allSheets.length > 0) {
      stylePayload.allSheets = existingStyle.allSheets;
    }

    let styleDoc;
    if (existingStyle) {
      styleDoc = await ProductStyle.findOneAndUpdate(
        { _id: existingStyle._id },
        {
          $set: stylePayload,
          $addToSet: { sourceFiles: data.sourceFile || 'new_added_without_SNG.xlsx' }
        },
        { new: true }
      );
      stylesUpdated++;
    } else {
      styleDoc = await ProductStyle.create({
        ...stylePayload,
        sourceFiles: [data.sourceFile || 'new_added_without_SNG.xlsx']
      });
      stylesCreated++;
    }

    // Track any previous parent styleRef that loses SKUs when we re-link to this styleId
    for (const oldSku of existingSkus) {
      if (oldSku.styleRef && String(oldSku.styleRef) !== String(styleDoc._id)) {
        affectedOldParentIds.add(String(oldSku.styleRef));
      }
    }

    // Upsert SKUs (never duplicate)
    for (const rawSku of rawStyle.skus) {
      const skuCode = String(rawSku.skuCode).trim();
      const sellerSkuCode = String(rawSku.sellerSkuCode).trim();
      const existing = existingSkuByCode.get(skuCode);
      const parsed = parseStyleCodeAndColour(sellerSkuCode);
      const colour = (existing?.colour || parsed.colour || primaryColour).trim().toUpperCase();

      await Sku.findOneAndUpdate(
        { skuCode },
        {
          $set: {
            styleRef: styleDoc._id,
            styleId,
            styleCode: existing?.styleCode || styleCode,
            brand: brandName,
            sellerSkuCode,
            skuId: String(rawSku.skuId || '').trim(),
            skuCode,
            van: existing?.van || sellerSkuCode,
            colour,
            size: String(rawSku.size || 'FREE').trim(),
            mrp: Number(rawSku.mrp) || 0,
            barcodeValue: existing?.barcodeValue || skuCode,
            barcodeType: existing?.barcodeType || 'CODE128',
            imageUrl: mainEntry ? mainEntry.cloudinaryUrl : '',
            status: 'Active',
            sourceType: 'excel',
            verificationStatus: 'verified'
          }
        },
        { upsert: true, new: true }
      );
      skusUpserted++;
    }

    // Upsert ProductImage docs (1 per uploaded image, keyed by cloudinaryPublicId)
    for (const entry of uploadedEntries) {
      await ProductImage.findOneAndUpdate(
        { cloudinaryPublicId: entry.cloudinaryPublicId },
        {
          $set: {
            filename: String(entry.num),
            originalFilename: `${styleId}_${entry.num}.${entry.format || 'jpg'}`,
            storedPath: '',
            thumbnailPath: '',
            urlPath: entry.cloudinaryUrl,
            thumbnailUrl: buildOptimizedThumb(entry.cloudinaryUrl),
            cloudinaryUrl: entry.cloudinaryUrl,
            cloudinaryPublicId: entry.cloudinaryPublicId,
            cloudinaryFolder: `products/${styleId}`,
            isPrimary: entry.num === 1,
            mimeType: entry.format === 'png' ? 'image/png' : entry.format === 'webp' ? 'image/webp' : 'image/jpeg',
            width: entry.width || 0,
            height: entry.height || 0,
            sizeBytes: entry.sizeBytes || 0,
            brand: brandName,
            styleId,
            styleCode,
            colour: primaryColour,
            skuAssociation: `${styleCode}-${primaryColour}`,
            imageSource: 'cloudinary_upload',
            verificationStatus: 'verified'
          }
        },
        { upsert: true, new: true }
      );
      imagesUpserted++;
    }

    await refreshStyleAggregates(styleDoc._id);
  }

  // Refresh aggregates on any parent style docs that had SKUs moved off them (without deleting them)
  for (const oldParentId of affectedOldParentIds) {
    await refreshStyleAggregates(oldParentId);
  }

  console.log('\n=== Database Save Summary ===');
  console.log(`Styles created:         ${stylesCreated}`);
  console.log(`Styles updated:         ${stylesUpdated}`);
  console.log(`SKUs upserted:          ${skusUpserted}`);
  console.log(`ProductImages upserted: ${imagesUpserted}`);
  console.log(`Parent styles refreshed:${affectedOldParentIds.size}`);
  if (missingImageStyles.length > 0) {
    console.log(`Styles with missing images: ${missingImageStyles.join(', ')}`);
  }

  await disconnectDB();
}

main().catch((err) => {
  console.error('[Fatal]', err.message);
  process.exit(1);
});
