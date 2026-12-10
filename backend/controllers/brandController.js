const Brand = require('../models/Brand');
const ProductStyle = require('../models/ProductStyle');
const Sku = require('../models/Sku');
const LabelTemplate = require('../models/LabelTemplate');
const ProductImage = require('../models/ProductImage');

async function listBrands(req, res, next) {
  try {
    const brands = await Brand.find().sort({ brandName: 1 }).lean();
    const [styleStats, skuStats, tplStats, imgStats] = await Promise.all([
      ProductStyle.aggregate([
        {
          $group: {
            _id: '$brandName',
            totalStyles: { $sum: 1 },
            categories: { $addToSet: '$category' },
            sampleImage: { $max: '$primaryImageUrl' },
          },
        },
      ]),
      Sku.aggregate([{ $group: { _id: '$brandName', totalSkus: { $sum: 1 } } }]),
      LabelTemplate.aggregate([{ $group: { _id: '$brandName', totalTemplates: { $sum: 1 } } }]),
      ProductImage.aggregate([{ $group: { _id: '$brandName', totalImages: { $sum: 1 }, sampleThumb: { $first: '$thumbnailUrl' } } }]),
    ]);

    const styleMap = new Map(styleStats.map((s) => [s._id, s]));
    const skuMap = new Map(skuStats.map((s) => [s._id, s.totalSkus]));
    const tplMap = new Map(tplStats.map((t) => [t._id, t.totalTemplates]));
    const imgMap = new Map(imgStats.map((i) => [i._id, i]));

    const enriched = brands.map((b) => {
      const st = styleMap.get(b.brandName) || { totalStyles: 0, categories: [], sampleImage: '' };
      const im = imgMap.get(b.brandName) || { totalImages: 0, sampleThumb: '' };
      return {
        ...b,
        totalStyles: st.totalStyles,
        totalSkus: skuMap.get(b.brandName) || 0,
        categories: (st.categories || []).filter(Boolean),
        totalTemplates: tplMap.get(b.brandName) || 0,
        totalImages: im.totalImages,
        coverImage: st.sampleImage || im.sampleThumb || '',
      };
    });

    res.json({ brands: enriched });
  } catch (err) {
    next(err);
  }
}

async function getBrandUniverse(req, res, next) {
  try {
    const brandName = decodeURIComponent(req.params.brandName).toUpperCase();
    const brand = await Brand.findOne({ $or: [{ brandName }, { brandId: brandName }] }).lean();
    if (!brand) return res.status(404).json({ error: 'Brand not found' });

    const [styles, skuCount, templateCount, images, categories, colours, sizes] = await Promise.all([
      ProductStyle.find({ brandName: brand.brandName }).sort({ styleId: 1 }).limit(100).lean(),
      Sku.countDocuments({ brandName: brand.brandName }),
      LabelTemplate.countDocuments({ brandName: brand.brandName }),
      ProductImage.find({ brandName: brand.brandName }).limit(24).lean(),
      ProductStyle.distinct('category', { brandName: brand.brandName }),
      Sku.distinct('colour', { brandName: brand.brandName }),
      Sku.distinct('size', { brandName: brand.brandName }),
    ]);

    res.json({
      brand,
      stats: {
        totalStyles: await ProductStyle.countDocuments({ brandName: brand.brandName }),
        totalSkus: skuCount,
        totalTemplates: templateCount,
        totalImages: await ProductImage.countDocuments({ brandName: brand.brandName }),
        categories: categories.filter(Boolean),
        colours: colours.filter((c) => c && c !== 'UNSPECIFIED'),
        sizes: sizes.filter((s) => s && s !== 'UNSPECIFIED'),
      },
      styles,
      images,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { listBrands, getBrandUniverse };
