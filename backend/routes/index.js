const express = require('express');
const { authenticate, authorize } = require('../middleware/auth');
const upload = require('../middleware/upload');

const authCtrl = require('../controllers/authController');
const brandCtrl = require('../controllers/brandController');
const categoryCtrl = require('../controllers/categoryController');
const productCtrl = require('../controllers/productController');
const skuCtrl = require('../controllers/skuController');
const imageCtrl = require('../controllers/imageController');
const templateCtrl = require('../controllers/templateController');
const printCtrl = require('../controllers/printController');
const importCtrl = require('../controllers/importController');
const reportCtrl = require('../controllers/reportController');

const ProductStyle = require('../models/ProductStyle');
const Sku = require('../models/Sku');

const router = express.Router();

// Health
router.get('/health', (_req, res) => res.json({ ok: true, service: 'HANUMAN FASHION | THREADSTOCK API' }));

// Auth
router.post('/auth/login', authCtrl.login);
router.get('/auth/me', authenticate, authCtrl.me);
router.get('/users', authenticate, authorize('admin'), authCtrl.listUsers);
router.post('/users', authenticate, authorize('admin'), authCtrl.createUser);
router.patch('/users/:id', authenticate, authorize('admin'), authCtrl.updateUser);

// Global Smart Search (with product photos)
router.get('/search', authenticate, async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) return res.json({ styles: [], skus: [] });
    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

    const [styles, skus] = await Promise.all([
      ProductStyle.find({
        $or: [{ styleId: rx }, { styleCode: rx }, { styleName: rx }, { brandName: rx }, { articleType: rx }, { category: rx }],
      })
        .limit(8)
        .lean(),
      Sku.find({
        $or: [{ skuCode: rx }, { sellerSkuCode: rx }, { skuId: rx }, { van: rx }, { colour: rx }, { size: rx }, { styleId: rx }],
      })
        .populate('styleRef', 'styleName primaryImageUrl articleType')
        .limit(10)
        .lean(),
    ]);

    res.json({ styles, skus });
  } catch (err) {
    next(err);
  }
});

// Brands & Categories
router.get('/brands', authenticate, brandCtrl.listBrands);
router.get('/brands/:brandName', authenticate, brandCtrl.getBrandUniverse);
router.get('/categories', authenticate, categoryCtrl.listCategories);

// Products / Styles
router.get('/products', authenticate, productCtrl.listProducts);
router.get('/products/:id', authenticate, productCtrl.getProductDetail);
router.patch('/products/:id', authenticate, authorize('admin'), productCtrl.updateProduct);

// SKUs
router.get('/skus', authenticate, skuCtrl.listSkus);
router.get('/skus/lookup/:code', authenticate, skuCtrl.lookupByCode);
router.get('/skus/:id', authenticate, skuCtrl.getSku);
router.patch('/skus/:id', authenticate, authorize('admin'), skuCtrl.updateSku);

// Images
router.get('/images', authenticate, imageCtrl.listImages);
router.post('/images/upload', authenticate, authorize('admin'), upload.single('image'), imageCtrl.uploadImage);
router.patch('/images/:id', authenticate, authorize('admin'), imageCtrl.updateImage);

// Label Templates
router.get('/templates', authenticate, templateCtrl.listTemplates);
router.get('/templates/:id', authenticate, templateCtrl.getTemplate);
router.post('/templates', authenticate, authorize('admin'), templateCtrl.createTemplate);
router.patch('/templates/:id', authenticate, authorize('admin'), templateCtrl.updateTemplate);
router.get('/templates/:id/download-lsdx', authenticate, templateCtrl.downloadOriginalLsdx);

// Barcodes, Printers & Printing
router.get('/barcodes/preview', printCtrl.generateBarcodePreview);
router.get('/printers', authenticate, printCtrl.listPrinters);
router.post('/printers', authenticate, authorize('admin'), printCtrl.savePrinter);
router.get('/print-jobs', authenticate, printCtrl.listPrintJobs);
router.post('/print-jobs', authenticate, authorize('admin', 'operator'), printCtrl.createPrintJob);
router.patch('/print-jobs/:id/cancel', authenticate, authorize('admin', 'operator'), printCtrl.cancelPrintJob);
router.post('/print-jobs/validate-excel', authenticate, authorize('admin', 'operator'), upload.single('file'), printCtrl.validateBulkExcel);
router.get('/print-jobs/bulk-template', authenticate, printCtrl.downloadBulkTemplate);

// Imports
router.get('/imports', authenticate, importCtrl.listImportJobs);
router.get('/imports/:id', authenticate, importCtrl.getImportJob);
router.get('/imports/:id/report', authenticate, importCtrl.downloadIssueReport);
router.post('/imports/upload', authenticate, authorize('admin'), upload.single('file'), importCtrl.uploadAndImport);
router.post('/imports/tvse-workspace', authenticate, authorize('admin'), importCtrl.reimportWorkspaceTvse);

// Analytics, Reports & Audit Logs
router.get('/analytics/overview', authenticate, reportCtrl.getAnalyticsOverview);
router.get('/reports/export/excel', authenticate, reportCtrl.exportExcelReport);
router.get('/reports/export/pdf', authenticate, reportCtrl.exportPdfReport);
router.get('/audit-logs', authenticate, authorize('admin'), reportCtrl.listAuditLogs);

module.exports = router;
