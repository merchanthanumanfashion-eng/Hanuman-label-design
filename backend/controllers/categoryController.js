const ProductStyle = require('../models/ProductStyle');
const Sku = require('../models/Sku');

async function listCategories(req, res, next) {
  try {
    const { brand } = req.query;
    const match = brand ? { brandName: brand.toUpperCase() } : {};

    const styleGroups = await ProductStyle.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$category',
          styleCount: { $sum: 1 },
          brands: { $addToSet: '$brandName' },
          subcategories: { $addToSet: '$subcategory' },
          sampleImages: { $push: '$primaryImageUrl' },
          styleIds: { $push: '$_id' },
        },
      },
      { $sort: { styleCount: -1 } },
    ]);

    const categories = await Promise.all(
      styleGroups.map(async (g) => {
        const [skuCount, colours, sizes] = await Promise.all([
          Sku.countDocuments({ styleRef: { $in: g.styleIds } }),
          Sku.distinct('colour', { styleRef: { $in: g.styleIds } }),
          Sku.distinct('size', { styleRef: { $in: g.styleIds } }),
        ]);

        const cleanColours = colours.filter((c) => c && c !== 'UNSPECIFIED');
        const cleanSizes = sizes.filter((s) => s && s !== 'UNSPECIFIED');

        return {
          category: g._id || 'Unclassified',
          styleCount: g.styleCount,
          skuCount,
          colourCount: cleanColours.length,
          colours: cleanColours,
          sizes: cleanSizes,
          brands: g.brands.filter(Boolean),
          subcategories: g.subcategories.filter(Boolean),
          photographs: g.sampleImages.filter(Boolean).slice(0, 4),
        };
      })
    );

    res.json({ categories });
  } catch (err) {
    next(err);
  }
}

module.exports = { listCategories };
