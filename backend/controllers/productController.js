const ProductStyle = require('../models/ProductStyle');
const Sku = require('../models/Sku');
const ProductImage = require('../models/ProductImage');
const LabelTemplate = require('../models/LabelTemplate');
const AuditLog = require('../models/AuditLog');

async function listProducts(req, res, next) {
  try {
    const {
      brand,
      category,
      subcategory,
      styleId,
      colour,
      size,
      hasLabels,
      hasImages,
      minMrp,
      maxMrp,
      search,
      sort = 'styleId',
      order = 'asc',
      page = 1,
      limit = 24,
    } = req.query;

    const filter = {};
    if (brand) filter.brandName = brand.toUpperCase();
    if (category) filter.category = new RegExp(`^${category}$`, 'i');
    if (subcategory) filter.subcategory = new RegExp(subcategory, 'i');
    if (styleId) filter.styleId = new RegExp(styleId, 'i');
    if (hasLabels === 'true') filter.hasLabels = true;
    if (hasLabels === 'false') filter.hasLabels = false;
    if (hasImages === 'true') filter.hasImages = true;
    if (hasImages === 'false') filter.hasImages = false;
    if (minMrp || maxMrp) {
      filter.mrp = {};
      if (minMrp) filter.mrp.$gte = Number(minMrp);
      if (maxMrp) filter.mrp.$lte = Number(maxMrp);
    }

    if (search) {
      const rx = new RegExp(search.trim(), 'i');
      const skuMatchingStyles = await Sku.distinct('styleRef', {
        $or: [{ skuCode: rx }, { sellerSkuCode: rx }, { skuId: rx }, { van: rx }, { colour: rx }, { size: rx }],
      });
      filter.$or = [
        { styleId: rx },
        { styleCode: rx },
        { styleName: rx },
        { brandName: rx },
        { articleType: rx },
        { category: rx },
        { _id: { $in: skuMatchingStyles } },
      ];
    }

    if (colour || size) {
      const skuFilter = {};
      if (colour) skuFilter.colour = new RegExp(`^${colour}$`, 'i');
      if (size) skuFilter.size = new RegExp(`^${size}$`, 'i');
      const matchedIds = await Sku.distinct('styleRef', skuFilter);
      filter._id = filter._id ? { $in: matchedIds } : { $in: matchedIds };
    }

    const pageNum = Math.max(1, parseInt(page, 10));
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10)));
    const sortObj = { [sort]: order === 'desc' ? -1 : 1 };

    const [total, styles] = await Promise.all([
      ProductStyle.countDocuments(filter),
      ProductStyle.find(filter)
        .sort(sortObj)
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
        .lean(),
    ]);

    const styleIds = styles.map((s) => s._id);
    const skuAgg = await Sku.aggregate([
      { $match: { styleRef: { $in: styleIds } } },
      {
        $group: {
          _id: '$styleRef',
          totalSkus: { $sum: 1 },
          colours: { $addToSet: '$colour' },
          sizes: { $addToSet: '$size' },
          minMrp: { $min: '$mrp' },
          maxMrp: { $max: '$mrp' },
        },
      },
    ]);
    const aggMap = new Map(skuAgg.map((a) => [String(a._id), a]));

    const items = styles.map((st) => {
      const agg = aggMap.get(String(st._id)) || { totalSkus: 0, colours: [], sizes: [] };
      return {
        ...st,
        totalSkus: agg.totalSkus,
        colours: agg.colours.filter((c) => c && c !== 'UNSPECIFIED'),
        sizes: agg.sizes.filter((s) => s && s !== 'UNSPECIFIED'),
        mrp: st.mrp || agg.maxMrp || agg.minMrp || null,
      };
    });

    res.json({
      items,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum),
      },
    });
  } catch (err) {
    next(err);
  }
}

async function getProductDetail(req, res, next) {
  try {
    const style = await ProductStyle.findById(req.params.id).lean();
    if (!style) return res.status(404).json({ error: 'Product style not found' });

    const [skus, images, templates] = await Promise.all([
      Sku.find({ styleRef: style._id }).sort({ colour: 1, size: 1 }).lean(),
      ProductImage.find({ $or: [{ styleRef: style._id }, { brandName: style.brandName, styleId: style.styleId }] }).lean(),
      LabelTemplate.find({ $or: [{ styleRef: style._id }, { brandName: style.brandName, styleId: style.styleId }] })
        .limit(50)
        .lean(),
    ]);

    // Build Colour x Size SKU Matrix
    const coloursSet = new Set();
    const sizesSet = new Set();
    const matrix = {};

    for (const sku of skus) {
      const clr = sku.colour || 'UNSPECIFIED';
      const sz = sku.size || 'UNSPECIFIED';
      coloursSet.add(clr);
      sizesSet.add(sz);
      if (!matrix[clr]) matrix[clr] = {};
      matrix[clr][sz] = sku;
    }

    const sizeOrder = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', '26', '28', '30', '32', '34', '36', '38', '40', '42', '44'];
    const sizes = Array.from(sizesSet).sort((a, b) => {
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
      images,
      templates,
      matrix: {
        colours: Array.from(coloursSet),
        sizes,
        cells: matrix,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function updateProduct(req, res, next) {
  try {
    const updates = { ...req.body, modifiedBy: req.user?.email || 'admin' };
    const style = await ProductStyle.findByIdAndUpdate(req.params.id, updates, { new: true });
    if (!style) return res.status(404).json({ error: 'Product style not found' });

    await AuditLog.create({
      actor: req.user?.email || 'admin',
      actorRole: req.user?.role || 'admin',
      action: 'UPDATE_STYLE',
      entityType: 'ProductStyle',
      entityId: String(style._id),
      details: updates,
    });

    res.json({ style });
  } catch (err) {
    next(err);
  }
}

module.exports = { listProducts, getProductDetail, updateProduct };
