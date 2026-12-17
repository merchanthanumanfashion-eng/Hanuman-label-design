const express = require('express');
const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit');

const Brand = require('../models/Brand');
const ProductStyle = require('../models/ProductStyle');
const Sku = require('../models/Sku');
const LabelTemplate = require('../models/LabelTemplate');
const ProductImage = require('../models/ProductImage');
const PrintJob = require('../models/PrintJob');
const ImportJob = require('../models/ImportJob');
const AuditLog = require('../models/AuditLog');
const { authenticate, authorizeRoles } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate, authorizeRoles('admin'));

// GET /api/reports/overview - Live MongoDB intelligence metrics
router.get('/overview', authenticate, async (req, res) => {
  try {
    const { brand, category } = req.query;
    const styleMatch = {};
    const skuMatch = {};
    if (brand) {
      styleMatch.brand = brand;
      skuMatch.brand = brand;
    }
    if (category) {
      styleMatch.category = category;
      const matchingStyleIds = await ProductStyle.find(styleMatch).distinct('_id');
      skuMatch.styleRef = { $in: matchingStyleIds };
    }

    const [
      allBrandsList,
      allCategoriesList,
      totalBrands,
      totalStyles,
      totalSkus,
      totalTemplates,
      totalImages,
      totalPrintJobs,
      stylesWithImages,
      duplicateSkus,
      needsReviewStyles,
      brandBreakdown,
      categoryBreakdown,
      colourDistribution,
      sizeDistribution,
      printingByBrand,
      recentImports,
      recentPrints
    ] = await Promise.all([
      ProductStyle.distinct('brand'),
      ProductStyle.distinct('category'),
      brand ? ProductStyle.distinct('brand', styleMatch).then((a) => a.length) : Brand.countDocuments({}),
      ProductStyle.countDocuments(styleMatch),
      Sku.countDocuments(skuMatch),
      LabelTemplate.countDocuments(brand ? { brand } : {}),
      ProductImage.countDocuments(brand ? { brand } : {}),
      PrintJob.countDocuments({}),
      ProductStyle.countDocuments({ ...styleMatch, primaryImage: { $ne: '' } }),
      Sku.countDocuments({ ...skuMatch, isDuplicate: true }),
      ProductStyle.countDocuments({ ...styleMatch, verificationStatus: 'needs_review' }),
      ProductStyle.aggregate([
        ...(Object.keys(styleMatch).length ? [{ $match: styleMatch }] : []),
        { $group: { _id: '$brand', styles: { $sum: 1 }, skus: { $sum: '$skuCount' }, templates: { $sum: '$labelTemplateCount' } } },
        { $sort: { skus: -1 } }
      ]),
      ProductStyle.aggregate([
        ...(Object.keys(styleMatch).length ? [{ $match: styleMatch }] : []),
        { $group: { _id: '$category', styles: { $sum: 1 }, skus: { $sum: '$skuCount' } } },
        { $sort: { styles: -1 } }
      ]),
      Sku.aggregate([
        ...(Object.keys(skuMatch).length ? [{ $match: skuMatch }] : []),
        { $group: { _id: '$colour', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 15 }
      ]),
      Sku.aggregate([
        ...(Object.keys(skuMatch).length ? [{ $match: skuMatch }] : []),
        { $group: { _id: '$size', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 15 }
      ]),
      PrintJob.aggregate([
        { $unwind: '$items' },
        ...(brand ? [{ $match: { 'items.brand': brand } }] : []),
        { $group: { _id: '$items.brand', labelsPrinted: { $sum: '$items.quantity' }, jobs: { $sum: 1 } } },
        { $sort: { labelsPrinted: -1 } }
      ]),
      ImportJob.find({}).sort({ createdAt: -1 }).limit(5).lean(),
      PrintJob.find({}).sort({ createdAt: -1 }).limit(8).lean()
    ]);

    res.json({
      filters: {
        brands: allBrandsList.filter(Boolean).sort(),
        categories: allCategoriesList.filter(Boolean).sort()
      },
      kpis: {
        totalBrands,
        totalStyles,
        totalSkus,
        totalTemplates,
        totalImages,
        totalPrintJobs,
        stylesWithImages,
        missingImages: totalStyles - stylesWithImages,
        duplicateSkus,
        needsReviewStyles
      },
      brandBreakdown,
      categoryBreakdown,
      colourDistribution,
      sizeDistribution,
      printingByBrand,
      recentImports,
      recentPrints
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/reports/duplicates
router.get('/duplicates', authenticate, async (req, res) => {
  const duplicates = await Sku.find({ isDuplicate: true }).limit(200).lean();
  res.json({ duplicates });
});

// GET /api/reports/audit-logs (Admin only)
router.get('/audit-logs', authenticate, authorizeRoles('admin'), async (req, res) => {
  const logs = await AuditLog.find({}).sort({ createdAt: -1 }).limit(100).lean();
  res.json({ logs });
});

// GET /api/reports/export/excel
router.get('/export/excel', authenticate, async (req, res) => {
  try {
    const wb = new ExcelJS.Workbook();
    const stylesSheet = wb.addWorksheet('Styles');
    stylesSheet.columns = [
      { header: 'Brand', key: 'brand', width: 20 },
      { header: 'Style ID', key: 'styleId', width: 16 },
      { header: 'Style Code', key: 'styleCode', width: 22 },
      { header: 'Style Name', key: 'styleName', width: 40 },
      { header: 'Category', key: 'category', width: 18 },
      { header: 'Subcategory', key: 'subcategory', width: 20 },
      { header: 'SKUs', key: 'skuCount', width: 10 },
      { header: 'Templates', key: 'labelTemplateCount', width: 12 },
      { header: 'Has Image', key: 'hasImage', width: 12 },
      { header: 'Verification', key: 'verificationStatus', width: 15 }
    ];

    const styles = await ProductStyle.find({}).sort({ brand: 1, styleCode: 1 }).lean();
    for (const st of styles) {
      stylesSheet.addRow({
        ...st,
        hasImage: st.primaryImage ? 'YES' : 'NO'
      });
    }

    const skuSheet = wb.addWorksheet('SKUs');
    skuSheet.columns = [
      { header: 'Brand', key: 'brand', width: 20 },
      { header: 'Style Code', key: 'styleCode', width: 22 },
      { header: 'SKU Code', key: 'skuCode', width: 24 },
      { header: 'Seller SKU', key: 'sellerSkuCode', width: 26 },
      { header: 'Colour', key: 'colour', width: 14 },
      { header: 'Size', key: 'size', width: 10 },
      { header: 'MRP', key: 'mrp', width: 10 },
      { header: 'Duplicate', key: 'isDuplicate', width: 12 }
    ];
    const skus = await Sku.find({}).sort({ brand: 1, styleCode: 1 }).limit(5000).lean();
    for (const sk of skus) {
      skuSheet.addRow(sk);
    }

    res.setHeader('Content-Disposition', 'attachment; filename="hanuman_fashion_threadstock_report.xlsx"');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    await wb.xlsx.write(res);
    res.end();
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/reports/export/pdf
router.get('/export/pdf', authenticate, async (req, res) => {
  try {
    const [totalBrands, totalStyles, totalSkus, totalTemplates, totalImages, brandStats] = await Promise.all([
      Brand.countDocuments({}),
      ProductStyle.countDocuments({}),
      Sku.countDocuments({}),
      LabelTemplate.countDocuments({}),
      ProductImage.countDocuments({}),
      ProductStyle.aggregate([
        { $group: { _id: '$brand', styles: { $sum: 1 }, skus: { $sum: '$skuCount' }, templates: { $sum: '$labelTemplateCount' } } },
        { $sort: { skus: -1 } }
      ])
    ]);

    const doc = new PDFDocument({ margin: 40 });
    res.setHeader('Content-Disposition', 'attachment; filename="hanuman_fashion_summary_report.pdf"');
    res.setHeader('Content-Type', 'application/pdf');
    doc.pipe(res);

    doc.fontSize(18).font('Helvetica-Bold').text('HANUMAN FASHION | THREADSTOCK');
    doc.fontSize(11).font('Helvetica').fillColor('#555555').text(`Intelligence & Catalog Audit Report — ${new Date().toLocaleDateString()}`);
    doc.moveDown();

    doc.fillColor('#111111').fontSize(12).font('Helvetica-Bold').text('Executive Summary');
    doc.fontSize(10).font('Helvetica')
      .text(`Total Brands: ${totalBrands}`)
      .text(`Total Unique Styles: ${totalStyles}`)
      .text(`Total SKUs: ${totalSkus}`)
      .text(`Total Label Templates: ${totalTemplates}`)
      .text(`Total Product Photographs: ${totalImages}`);
    doc.moveDown();

    doc.fontSize(12).font('Helvetica-Bold').text('Brand-Wise Breakdown');
    doc.moveDown(0.5);
    for (const b of brandStats) {
      doc.fontSize(10).font('Helvetica-Bold').text(`${b._id}`, { continued: true })
        .font('Helvetica').text(` — Styles: ${b.styles} | SKUs: ${b.skus} | Label Templates: ${b.templates}`);
    }

    doc.end();
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/reports/backup (Admin only) - JSON database snapshot
router.get('/backup', authenticate, authorizeRoles('admin'), async (req, res) => {
  const [brands, styles, skus] = await Promise.all([
    Brand.find({}).lean(),
    ProductStyle.find({}).lean(),
    Sku.find({}).lean()
  ]);
  res.setHeader('Content-Disposition', `attachment; filename="threadstock_backup_${Date.now()}.json"`);
  res.json({ exportedAt: new Date(), brands, styles, skus });
});

module.exports = router;
