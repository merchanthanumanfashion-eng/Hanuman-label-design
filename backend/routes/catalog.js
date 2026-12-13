const express = require('express');
const Brand = require('../models/Brand');
const ProductStyle = require('../models/ProductStyle');
const Sku = require('../models/Sku');
const LabelTemplate = require('../models/LabelTemplate');
const ProductImage = require('../models/ProductImage');
const { authenticate, authorizeRoles, recordAudit } = require('../middleware/auth');

const router = express.Router();
const categoryCache = new Map();
const CATEGORY_CACHE_TTL_MS = 10 * 60 * 1000;

// GET /api/catalog/brands - Brand Universe with live stats
router.get('/brands', authenticate, async (req, res) => {
  try {
    const brands = await Brand.find({}).sort({ name: 1 }).lean();

    const [styleStats, skuStats, tplStats, imgStats] = await Promise.all([
      ProductStyle.aggregate([
        {
          $group: {
            _id: '$brand',
            styleCount: { $sum: 1 },
            categories: { $addToSet: '$category' },
            sampleImage: { $first: '$primaryImage' }
          }
        }
      ]),
      Sku.aggregate([
        { $group: { _id: '$brand', skuCount: { $sum: 1 } } }
      ]),
      LabelTemplate.aggregate([
        { $group: { _id: '$brand', templateCount: { $sum: 1 } } }
      ]),
      ProductImage.aggregate([
        { $group: { _id: '$brand', imageCount: { $sum: 1 }, sampleThumb: { $first: '$thumbnailUrl' } } }
      ])
    ]);

    const styleMap = new Map(styleStats.map(s => [s._id, s]));
    const skuMap = new Map(skuStats.map(s => [s._id, s.skuCount]));
    const tplMap = new Map(tplStats.map(s => [s._id, s.templateCount]));
    const imgMap = new Map(imgStats.map(s => [s._id, s]));

    const enriched = brands.map(b => {
      const st = styleMap.get(b.name) || {};
      const im = imgMap.get(b.name) || {};
      return {
        ...b,
        styleCount: st.styleCount || 0,
        skuCount: skuMap.get(b.name) || 0,
        templateCount: tplMap.get(b.name) || 0,
        imageCount: im.imageCount || 0,
        categories: (st.categories || []).filter(Boolean),
        coverImage: st.sampleImage || im.sampleThumb || ''
      };
    });

    res.json({ brands: enriched });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/catalog/categories - Category Explorer
router.get('/categories', authenticate, async (req, res) => {
  try {
    const { brand } = req.query;
    const cacheKey = brand ? String(brand).toUpperCase() : '__ALL__';
    const cached = categoryCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < CATEGORY_CACHE_TTL_MS) {
      return res.json({ categories: cached.data });
    }

    const match = brand ? { brand: new RegExp(`^${String(brand).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') } : {};

    const categories = await ProductStyle.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$category',
          styleCount: { $sum: 1 },
          skuCount: { $sum: '$skuCount' },
          brands: { $addToSet: '$brand' },
          subcategories: { $addToSet: '$subcategory' },
          colours: { $push: '$colours' },
          sizes: { $push: '$sizes' },
          images: {
            $push: {
              $cond: [
                { $ne: [{ $ifNull: ['$cloudinaryUrl', ''] }, ''] },
                '$cloudinaryUrl',
                {
                  $cond: [
                    { $ne: [{ $ifNull: ['$primaryImage', ''] }, ''] },
                    '$primaryImage',
                    '$$REMOVE'
                  ]
                }
              ]
            }
          }
        }
      },
      { $sort: { styleCount: -1 } }
    ]);

    const formatted = categories.map(c => {
      const colourSet = new Set();
      (c.colours || []).forEach(arr => (arr || []).forEach(x => colourSet.add(x)));
      const sizeSet = new Set();
      (c.sizes || []).forEach(arr => (arr || []).forEach(x => sizeSet.add(x)));
      const validImgs = (c.images || []).slice(0, 4);

      return {
        category: c._id || 'Unclassified',
        styleCount: c.styleCount,
        skuCount: c.skuCount,
        brands: (c.brands || []).filter(Boolean),
        subcategories: (c.subcategories || []).filter(Boolean),
        colourCount: colourSet.size,
        sizes: Array.from(sizeSet),
        photos: validImgs
      };
    });

    categoryCache.set(cacheKey, { ts: Date.now(), data: formatted });
    res.json({ categories: formatted });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/catalog/styles - Visual Product Catalogue & Style Explorer
router.get('/styles', authenticate, async (req, res) => {
  try {
    const {
      brand, category, subcategory, styleId, styleName, colour, size,
      company, sheet, status,
      mrpMin, mrpMax, skuCode, labelAvailability, verificationStatus,
      q, sort = 'styleName', order = 'asc', page = 1, limit = 24
    } = req.query;

    const filter = {};
    if (brand) filter.brand = new RegExp(`^${String(brand).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    if (category) filter.category = category;
    if (subcategory) filter.subcategory = subcategory;
    if (styleId) filter.styleId = { $regex: styleId, $options: 'i' };
    if (styleName) filter.styleName = { $regex: styleName, $options: 'i' };
    if (colour) filter.colours = colour.toUpperCase();
    if (size) filter.sizes = size.toUpperCase();
    if (verificationStatus) filter.verificationStatus = verificationStatus;
    const companyFilter = String(company || sheet || '').trim();
    if (companyFilter) {
      filter.allSheets = { $regex: companyFilter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    }
    if (status) {
      filter.status = status === 'Rejects' ? 'Marketplace - Rejects' : status;
    }
    if (mrpMin || mrpMax) {
      filter.mrpMax = {};
      if (mrpMin) filter.mrpMax.$gte = Number(mrpMin);
      if (mrpMax) filter.mrpMax.$lte = Number(mrpMax);
    }
    if (labelAvailability === 'available') filter.labelTemplateCount = { $gt: 0 };
    if (labelAvailability === 'missing') filter.labelTemplateCount = 0;

    if (skuCode) {
      const matchingSkus = await Sku.find({
        $or: [
          { skuCode: { $regex: skuCode, $options: 'i' } },
          { sellerSkuCode: { $regex: skuCode, $options: 'i' } },
          { van: { $regex: skuCode, $options: 'i' } }
        ]
      }).distinct('styleRef');
      filter._id = { $in: matchingSkus };
    }

    if (q) {
      filter.$or = [
        { styleCode: { $regex: q, $options: 'i' } },
        { styleName: { $regex: q, $options: 'i' } },
        { styleId: { $regex: q, $options: 'i' } },
        { brand: { $regex: q, $options: 'i' } },
        { articleType: { $regex: q, $options: 'i' } },
        { category: { $regex: q, $options: 'i' } },
        { sellerSkuCodes: { $regex: q, $options: 'i' } },
        { skuIds: { $regex: q, $options: 'i' } }
      ];
    }

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 24));
    const sortDir = order === 'desc' ? -1 : 1;
    const sortObj = { [sort]: sortDir };

    const [styles, total] = await Promise.all([
      ProductStyle.find(filter)
        .select('styleId styleCode styleName brand articleType category subcategory primaryImage cloudinaryUrl hasImage status colours sizes mrpMin mrpMax skuCount labelTemplateCount')
        .sort(sortObj)
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
        .lean(),
      ProductStyle.countDocuments(filter)
    ]);

    // Backfill primaryImage from ProductStyle.images or ProductImage if empty
    const missingStyleIds = styles.filter(s => !s.primaryImage && !(s.images && s.images.length)).map(s => s.styleId).filter(Boolean);
    const fallbackImagesByStyleId = new Map();
    if (missingStyleIds.length > 0) {
      const imgs = await ProductImage.find({ styleId: { $in: missingStyleIds } }).sort({ isPrimary: -1, createdAt: 1 }).lean();
      for (const im of imgs) {
        if (!fallbackImagesByStyleId.has(im.styleId) && (im.urlPath || im.thumbnailUrl)) {
          fallbackImagesByStyleId.set(im.styleId, im.urlPath || im.thumbnailUrl);
        }
      }
    }

    const enrichedStyles = styles.map(s => {
      const resolved = s.primaryImage || (s.images && s.images[0]) || fallbackImagesByStyleId.get(s.styleId) || '';
      return {
        ...s,
        primaryImage: resolved,
        cloudinaryUrl: s.cloudinaryUrl || '',
        imageUrl: s.cloudinaryUrl || resolved
      };
    });

    res.json({
      styles: enrichedStyles,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum)
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/catalog/styles/:id - Product Detail Page with SKU variation matrix
router.get('/styles/:id', authenticate, async (req, res) => {
  try {
    const style = await ProductStyle.findById(req.params.id).lean();
    if (!style) return res.status(404).json({ error: 'Product style not found' });

    const [skus, templates, images, otherColours] = await Promise.all([
      Sku.find({ $or: [{ styleRef: style._id }, { styleId: style.styleId }] }).sort({ colour: 1, size: 1 }).lean(),
      LabelTemplate.find({ brand: style.brand, styleCode: style.styleCode }).select('-elements').limit(50).lean(),
      ProductImage.find(
        style.styleId
          ? { styleId: style.styleId }
          : { brand: style.brand, styleCode: style.styleCode }
      ).sort({ isPrimary: -1, createdAt: 1 }).lean(),
      ProductStyle.find({ brand: style.brand, styleCode: style.styleCode, _id: { $ne: style._id } })
        .select('_id styleId styleName colours primaryImage status')
        .sort({ styleId: 1 })
        .lean()
    ]);

    const colourImages = { ...(style.colourImages || {}) };
    for (const sk of skus) {
      if (sk.colour && sk.imageUrl && !colourImages[sk.colour]) {
        colourImages[sk.colour] = sk.imageUrl;
      }
    }
    for (const im of images) {
      if (im.colour && (im.urlPath || im.thumbnailUrl) && !colourImages[im.colour]) {
        colourImages[im.colour] = im.urlPath || im.thumbnailUrl;
      }
    }

    const resolvedPrimary =
      style.primaryImage ||
      Object.values(colourImages)[0] ||
      (style.images && style.images[0]) ||
      images.find(i => i.isPrimary)?.urlPath ||
      images[0]?.urlPath ||
      '';
    style.primaryImage = resolvedPrimary;
    style.cloudinaryUrl = style.cloudinaryUrl || '';
    style.imageUrl = style.cloudinaryUrl || resolvedPrimary;
    style.colourImages = colourImages;

    // Build Colour x Size variation matrix
    const sizeSet = new Set();
    const colourSet = new Set();
    const matrix = {};
    for (const sku of skus) {
      const c = sku.colour || 'UNSPECIFIED';
      const s = sku.size || 'FREE';
      colourSet.add(c);
      sizeSet.add(s);
      if (!matrix[c]) matrix[c] = {};
      matrix[c][s] = sku;
    }

    const sizeOrder = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', '3XL', '26', '28', '30', '32', '34', '36', '38', '40', '42', '44', 'FREE'];
    const sortedSizes = Array.from(sizeSet).sort((a, b) => {
      const ia = sizeOrder.indexOf(a.toUpperCase());
      const ib = sizeOrder.indexOf(b.toUpperCase());
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });

    res.json({
      style,
      skus,
      templates,
      images,
      colourImages,
      otherColours,
      matrix: {
        colours: Array.from(colourSet).sort(),
        sizes: sortedSizes,
        cells: matrix
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/catalog/styles/:id (Admin only)
router.patch('/styles/:id', authenticate, authorizeRoles('admin'), async (req, res) => {
  try {
    const allowed = ['styleName', 'articleType', 'category', 'subcategory', 'description', 'status', 'verificationStatus'];
    const updates = {};
    for (const k of allowed) {
      if (req.body[k] !== undefined) updates[k] = req.body[k];
    }
    const updated = await ProductStyle.findByIdAndUpdate(req.params.id, { $set: updates }, { new: true });
    if (!updated) return res.status(404).json({ error: 'Style not found' });
    await recordAudit(req, 'UPDATE_STYLE', 'ProductStyle', updated._id, updates);
    res.json({ style: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/catalog/skus - SKU Explorer
router.get('/skus', authenticate, async (req, res) => {
  try {
    const {
      brand, styleCode, colour, size, status, isDuplicate, q, ids,
      page = 1, limit = 50
    } = req.query;

    const filter = {};
    if (ids) {
      filter._id = { $in: String(ids).split(',').map((s) => s.trim()).filter(Boolean) };
    }
    if (brand) filter.brand = new RegExp(`^${String(brand).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    if (styleCode) filter.styleCode = { $regex: styleCode, $options: 'i' };
    if (colour) filter.colour = colour.toUpperCase();
    if (size) filter.size = size.toUpperCase();
    if (status) filter.status = status;
    if (isDuplicate === 'true') filter.isDuplicate = true;
    if (q) {
      filter.$or = [
        { skuCode: { $regex: q, $options: 'i' } },
        { sellerSkuCode: { $regex: q, $options: 'i' } },
        { skuId: { $regex: q, $options: 'i' } },
        { van: { $regex: q, $options: 'i' } },
        { styleCode: { $regex: q, $options: 'i' } },
        { brand: { $regex: q, $options: 'i' } },
        { colour: { $regex: q, $options: 'i' } }
      ];
    }

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(200, Math.max(1, Number(limit) || 50));

    const [skus, total] = await Promise.all([
      Sku.find(filter).populate('styleRef', 'styleName primaryImage category articleType styleId styleCode').sort({ brand: 1, styleCode: 1, colour: 1, size: 1 }).skip((pageNum - 1) * limitNum).limit(limitNum).lean(),
      Sku.countDocuments(filter)
    ]);

    res.json({
      skus,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/catalog/skus/:id (Admin only)
router.patch('/skus/:id', authenticate, authorizeRoles('admin'), async (req, res) => {
  try {
    const allowed = ['mrp', 'colour', 'size', 'barcodeValue', 'barcodeType', 'status', 'verificationStatus'];
    const updates = {};
    for (const k of allowed) {
      if (req.body[k] !== undefined) updates[k] = req.body[k];
    }
    const updated = await Sku.findByIdAndUpdate(req.params.id, { $set: updates }, { new: true });
    if (!updated) return res.status(404).json({ error: 'SKU not found' });
    await recordAudit(req, 'UPDATE_SKU', 'Sku', updated._id, updates);
    res.json({ sku: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/catalog/search - Global Smart Search with product photos
router.get('/search', authenticate, async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) return res.json({ styles: [], skus: [], brands: [] });

    const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

    const [brands, styles, skus] = await Promise.all([
      Brand.find({ name: regex }).limit(5).lean(),
      ProductStyle.find({
        $or: [
          { styleId: regex },
          { styleCode: regex },
          { styleName: regex },
          { brand: regex },
          { articleType: regex }
        ]
      }).limit(8).lean(),
      Sku.find({
        $or: [
          { sellerSkuCode: regex },
          { skuId: regex },
          { skuCode: regex },
          { van: regex },
          { barcodeValue: regex },
          { colour: regex }
        ]
      }).populate('styleRef', 'styleName primaryImage articleType styleId styleCode').limit(10).lean()
    ]);

    res.json({ brands, styles, skus });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/catalog/filters - Distinct filter values
router.get('/filters', authenticate, async (req, res) => {
  try {
    const [brands, categories, colours, sizes, companies, statuses] = await Promise.all([
      Brand.distinct('name'),
      ProductStyle.distinct('category'),
      Sku.distinct('colour'),
      Sku.distinct('size'),
      ProductStyle.distinct('allSheets'),
      ProductStyle.distinct('status')
    ]);
    res.json({
      brands: brands.filter(Boolean).sort(),
      categories: categories.filter(Boolean).sort(),
      colours: colours.filter(Boolean).sort(),
      sizes: sizes.filter(Boolean).sort(),
      companies: companies.filter(Boolean).sort(),
      statuses: statuses.filter(Boolean).sort()
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
