const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit');
const Brand = require('../models/Brand');
const ProductStyle = require('../models/ProductStyle');
const Sku = require('../models/Sku');
const ProductImage = require('../models/ProductImage');
const LabelTemplate = require('../models/LabelTemplate');
const PrintJob = require('../models/PrintJob');
const ImportJob = require('../models/ImportJob');
const AuditLog = require('../models/AuditLog');

async function getAnalyticsOverview(req, res, next) {
  try {
    const [
      totalBrands,
      totalStyles,
      totalSkus,
      totalImages,
      missingImagesCount,
      totalTemplates,
      totalPrintJobs,
      duplicateSkusCount,
      manualReviewCount,
      brandWise,
      categoryWise,
      colourWise,
      sizeWise,
      printActivityByBrand,
      recentImports,
      recentPrints,
    ] = await Promise.all([
      Brand.countDocuments(),
      ProductStyle.countDocuments(),
      Sku.countDocuments(),
      ProductImage.countDocuments(),
      ProductStyle.countDocuments({ hasImages: false }),
      LabelTemplate.countDocuments(),
      PrintJob.countDocuments(),
      Sku.countDocuments({ isDuplicate: true }),
      Sku.countDocuments({ needsReview: true }),
      ProductStyle.aggregate([
        { $group: { _id: '$brandName', styles: { $sum: 1 }, withImages: { $sum: { $cond: ['$hasImages', 1, 0] } } } },
        { $sort: { styles: -1 } },
      ]),
      ProductStyle.aggregate([
        { $group: { _id: '$category', styles: { $sum: 1 } } },
        { $sort: { styles: -1 } },
      ]),
      Sku.aggregate([
        { $match: { colour: { $ne: 'UNSPECIFIED' } } },
        { $group: { _id: '$colour', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 15 },
      ]),
      Sku.aggregate([
        { $match: { size: { $ne: 'UNSPECIFIED' } } },
        { $group: { _id: '$size', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 15 },
      ]),
      PrintJob.aggregate([
        { $group: { _id: '$brandName', jobs: { $sum: 1 }, labelsPrinted: { $sum: '$totalLabels' } } },
        { $sort: { labelsPrinted: -1 } },
      ]),
      ImportJob.find().sort({ createdAt: -1 }).limit(5).lean(),
      PrintJob.find().sort({ createdAt: -1 }).limit(8).lean(),
    ]);

    const skuByBrand = await Sku.aggregate([{ $group: { _id: '$brandName', skus: { $sum: 1 } } }]);
    const skuBrandMap = new Map(skuByBrand.map((s) => [s._id, s.skus]));

    res.json({
      summary: {
        totalBrands,
        totalStyles,
        totalSkus,
        totalImages,
        missingImagesCount,
        totalTemplates,
        totalPrintJobs,
        duplicateSkusCount,
        manualReviewCount,
      },
      brandWise: brandWise.map((b) => ({
        brandName: b._id,
        styles: b.styles,
        skus: skuBrandMap.get(b._id) || 0,
        withImages: b.withImages,
      })),
      categoryWise: categoryWise.map((c) => ({ category: c._id || 'Unclassified', styles: c.styles })),
      colourWise: colourWise.map((c) => ({ colour: c._id, count: c.count })),
      sizeWise: sizeWise.map((s) => ({ size: s._id, count: s.count })),
      printActivityByBrand,
      recentImports,
      recentPrints,
    });
  } catch (err) {
    next(err);
  }
}

async function exportExcelReport(req, res, next) {
  try {
    const wb = new ExcelJS.Workbook();
    const summarySheet = wb.addWorksheet('Brand Summary');
    summarySheet.columns = [
      { header: 'Brand', key: 'brand', width: 24 },
      { header: 'Total Styles', key: 'styles', width: 14 },
      { header: 'Total SKUs', key: 'skus', width: 14 },
      { header: 'Label Templates', key: 'templates', width: 16 },
      { header: 'Product Photos', key: 'images', width: 16 },
    ];

    const brands = await Brand.find().sort({ brandName: 1 }).lean();
    for (const b of brands) {
      const [styles, skus, templates, images] = await Promise.all([
        ProductStyle.countDocuments({ brandName: b.brandName }),
        Sku.countDocuments({ brandName: b.brandName }),
        LabelTemplate.countDocuments({ brandName: b.brandName }),
        ProductImage.countDocuments({ brandName: b.brandName }),
      ]);
      summarySheet.addRow({ brand: b.brandName, styles, skus, templates, images });
    }

    const dupSheet = wb.addWorksheet('Duplicate & Review SKUs');
    dupSheet.columns = [
      { header: 'Brand', key: 'brandName', width: 20 },
      { header: 'Style ID', key: 'styleId', width: 20 },
      { header: 'SKU Code', key: 'skuCode', width: 24 },
      { header: 'Seller SKU', key: 'sellerSkuCode', width: 24 },
      { header: 'Colour', key: 'colour', width: 14 },
      { header: 'Size', key: 'size', width: 10 },
      { header: 'Duplicate', key: 'isDuplicate', width: 12 },
      { header: 'Needs Review', key: 'needsReview', width: 14 },
    ];
    const flagged = await Sku.find({ $or: [{ isDuplicate: true }, { needsReview: true }] }).limit(1000).lean();
    flagged.forEach((f) => dupSheet.addRow(f));

    res.setHeader('Content-Disposition', 'attachment; filename="hanuman_fashion_analytics_report.xlsx"');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    await wb.xlsx.write(res);
    res.end();
  } catch (err) {
    next(err);
  }
}

async function exportPdfReport(req, res, next) {
  try {
    const doc = new PDFDocument({ margin: 40 });
    res.setHeader('Content-Disposition', 'attachment; filename="hanuman_fashion_analytics_report.pdf"');
    res.setHeader('Content-Type', 'application/pdf');
    doc.pipe(res);

    doc.font('Helvetica-Bold').fontSize(18).text('HANUMAN FASHION | THREADSTOCK');
    doc.font('Helvetica').fontSize(11).text(`Inventory & Label Intelligence Report — ${new Date().toLocaleString()}`);
    doc.moveDown();

    const brands = await Brand.find().sort({ brandName: 1 }).lean();
    for (const b of brands) {
      const [styles, skus, templates, images] = await Promise.all([
        ProductStyle.countDocuments({ brandName: b.brandName }),
        Sku.countDocuments({ brandName: b.brandName }),
        LabelTemplate.countDocuments({ brandName: b.brandName }),
        ProductImage.countDocuments({ brandName: b.brandName }),
      ]);
      doc.font('Helvetica-Bold').fontSize(11).text(b.brandName);
      doc.font('Helvetica').fontSize(10).text(`   Styles: ${styles}   |   SKUs: ${skus}   |   Templates: ${templates}   |   Images: ${images}`);
      doc.moveDown(0.4);
    }

    doc.end();
  } catch (err) {
    next(err);
  }
}

async function listAuditLogs(req, res, next) {
  try {
    const logs = await AuditLog.find().sort({ createdAt: -1 }).limit(100).lean();
    res.json({ logs });
  } catch (err) {
    next(err);
  }
}

module.exports = { getAnalyticsOverview, exportExcelReport, exportPdfReport, listAuditLogs };
