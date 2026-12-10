const Sku = require('../models/Sku');
const AuditLog = require('../models/AuditLog');

async function listSkus(req, res, next) {
  try {
    const { brand, styleId, colour, size, status, needsReview, search, page = 1, limit = 30 } = req.query;
    const filter = {};
    if (brand) filter.brandName = brand.toUpperCase();
    if (styleId) filter.styleId = new RegExp(styleId, 'i');
    if (colour) filter.colour = new RegExp(`^${colour}$`, 'i');
    if (size) filter.size = new RegExp(`^${size}$`, 'i');
    if (status) filter.skuStatus = status;
    if (needsReview === 'true') filter.needsReview = true;

    if (search) {
      const rx = new RegExp(search.trim(), 'i');
      filter.$or = [
        { skuCode: rx },
        { sellerSkuCode: rx },
        { skuId: rx },
        { van: rx },
        { styleId: rx },
        { brandName: rx },
        { colour: rx },
      ];
    }

    const pageNum = Math.max(1, parseInt(page, 10));
    const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10)));

    const [total, items] = await Promise.all([
      Sku.countDocuments(filter),
      Sku.find(filter)
        .populate('styleRef', 'styleName articleType category primaryImageUrl')
        .sort({ brandName: 1, styleId: 1, colour: 1, size: 1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
        .lean(),
    ]);

    res.json({
      items,
      pagination: { total, page: pageNum, limit: limitNum, totalPages: Math.ceil(total / limitNum) },
    });
  } catch (err) {
    next(err);
  }
}

async function getSku(req, res, next) {
  try {
    const sku = await Sku.findById(req.params.id).populate('styleRef').populate('labelTemplateRef').lean();
    if (!sku) return res.status(404).json({ error: 'SKU not found' });
    res.json({ sku });
  } catch (err) {
    next(err);
  }
}

async function lookupByCode(req, res, next) {
  try {
    const code = decodeURIComponent(req.params.code).trim();
    const rx = new RegExp(`^${code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    const sku = await Sku.findOne({
      $or: [{ skuCode: rx }, { sellerSkuCode: rx }, { skuId: rx }, { van: rx }, { barcodeValue: rx }],
    })
      .populate('styleRef')
      .lean();
    if (!sku) return res.status(404).json({ error: `No SKU found matching "${code}"` });
    res.json({ sku });
  } catch (err) {
    next(err);
  }
}

async function updateSku(req, res, next) {
  try {
    const updates = { ...req.body, modifiedBy: req.user?.email || 'admin' };
    const sku = await Sku.findByIdAndUpdate(req.params.id, updates, { new: true });
    if (!sku) return res.status(404).json({ error: 'SKU not found' });

    await AuditLog.create({
      actor: req.user?.email || 'admin',
      actorRole: req.user?.role || 'admin',
      action: 'UPDATE_SKU',
      entityType: 'Sku',
      entityId: String(sku._id),
      details: updates,
    });
    res.json({ sku });
  } catch (err) {
    next(err);
  }
}

module.exports = { listSkus, getSku, lookupByCode, updateSku };
