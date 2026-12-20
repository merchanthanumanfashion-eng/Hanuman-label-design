const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const XLSX = require('xlsx');
const ImportJob = require('../models/ImportJob');
const Brand = require('../models/Brand');
const ProductStyle = require('../models/ProductStyle');
const Sku = require('../models/Sku');
const LabelTemplate = require('../models/LabelTemplate');
const ProductImage = require('../models/ProductImage');
const ListingSyncItem = require('../models/ListingSyncItem');
const { authenticate, authorizeRoles, recordAudit } = require('../middleware/auth');
const { runZipImport, runExcelImport, parseExcelBuffer } = require('../services/importEngine');

const router = express.Router();
router.use(authenticate, authorizeRoles('admin'));
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 300 * 1024 * 1024 } });

// GET /api/imports/jobs
router.get('/jobs', authenticate, async (req, res) => {
  const jobs = await ImportJob.find({}).sort({ createdAt: -1 }).limit(30).lean();
  res.json({ jobs });
});

// GET /api/imports/jobs/:jobId/report
router.get('/jobs/:jobId/report', authenticate, async (req, res) => {
  const job = await ImportJob.findOne({ jobId: req.params.jobId }).lean();
  if (!job) return res.status(404).json({ error: 'Import job not found' });

  if (req.query.format === 'csv') {
    const lines = ['File,Severity,Reason,Details'];
    for (const e of job.errors || []) {
      lines.push(`"${(e.file || '').replace(/"/g, '""')}","${e.severity}","${(e.reason || '').replace(/"/g, '""')}","${(e.details || '').replace(/"/g, '""')}"`);
    }
    res.setHeader('Content-Disposition', `attachment; filename="${job.jobId}_report.csv"`);
    res.setHeader('Content-Type', 'text/csv');
    return res.send(lines.join('\n'));
  }

  if (job.reportPath && fs.existsSync(job.reportPath)) {
    return res.download(job.reportPath, `${job.jobId}_report.json`);
  }
  res.json({ job });
});

// POST /api/imports/tvse-default (Admin only) - Import TVSE FILES.zip from server workspace
router.post('/tvse-default', authenticate, authorizeRoles('admin'), async (req, res) => {
  try {
    const zipPath = path.resolve(__dirname, '../../TVSE FILES.zip');
    if (!fs.existsSync(zipPath)) {
      return res.status(404).json({ error: 'TVSE FILES.zip not found in workspace root' });
    }
    const buf = fs.readFileSync(zipPath);
    const io = req.app.get('io');
    const clearExisting = req.body.clearExisting === true;

    const job = await runZipImport(buf, 'TVSE FILES.zip', {
      triggeredBy: req.user.username,
      io,
      clearExisting
    });

    await recordAudit(req, 'IMPORT_TVSE_ZIP', 'ImportJob', job.jobId, job.summary);
    res.status(201).json({ job });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/imports/upload (Admin only) - Upload ZIP or Excel (.xlsx/.xls) file
router.post('/upload', authenticate, authorizeRoles('admin'), upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    const ext = path.extname(req.file.originalname).toLowerCase();
    if (!['.zip', '.xlsx', '.xls'].includes(ext)) {
      return res.status(400).json({ error: 'Please upload a .zip archive or .xlsx/.xls Excel workbook' });
    }

    const io = req.app.get('io');
    const clearExisting = req.body.clearExisting === 'true' || req.body.clearExisting === true;
    const isExcel = ext === '.xlsx' || ext === '.xls';
    const job = isExcel
      ? await runExcelImport(req.file.buffer, req.file.originalname, {
          triggeredBy: req.user.username,
          io,
          clearExisting: false
        })
      : await runZipImport(req.file.buffer, req.file.originalname, {
          triggeredBy: req.user.username,
          io,
          clearExisting
        });

    await recordAudit(req, isExcel ? 'IMPORT_UPLOAD_EXCEL' : 'IMPORT_UPLOAD_ZIP', 'ImportJob', job.jobId, job.summary);
    res.status(201).json({ job });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/imports/overview
router.get('/overview', authenticate, async (req, res) => {
  try {
    const [
      activeMasterJob,
      latestCompletedJob,
      totalBrands,
      totalStyles,
      totalSkus,
      totalTemplates,
      totalImages,
      missingImages,
      pendingMyntraSync,
      duplicateSkus,
      coloursList,
      sizesList,
      brandsList
    ] = await Promise.all([
      ImportJob.findOne({ isActiveMaster: true, status: 'completed' }).sort({ createdAt: -1 }).lean(),
      ImportJob.findOne({ status: 'completed' }).sort({ createdAt: -1 }).lean(),
      Brand.countDocuments({ styleCount: { $gt: 0 } }),
      ProductStyle.countDocuments({}),
      Sku.countDocuments({}),
      LabelTemplate.countDocuments({}),
      ProductImage.countDocuments({}),
      ProductStyle.countDocuments({ primaryImage: '' }),
      ListingSyncItem.countDocuments({ syncStatus: { $in: ['pending', 'failed'] } }),
      Sku.countDocuments({ isDuplicate: true }),
      Sku.distinct('colour'),
      Sku.distinct('size'),
      ProductStyle.distinct('brand')
    ]);

    const activeMaster = activeMasterJob || latestCompletedJob || null;

    res.json({
      activeMaster,
      kpis: {
        totalFilesProcessed: activeMaster?.summary?.totalFilesProcessed ?? (activeMaster ? 1 : 0),
        successfulImports: activeMaster?.summary?.successfulImports ?? totalSkus,
        failedImports: activeMaster?.summary?.failedImports ?? 0,
        totalBrands,
        totalStyles,
        totalSkus,
        totalColours: coloursList.filter(Boolean).length,
        totalSizes: sizesList.filter(Boolean).length,
        totalImages,
        totalLsdxTemplates: totalTemplates,
        duplicateRecords: activeMaster?.summary?.duplicateRecords ?? duplicateSkus,
        missingImages,
        unmatchedLabels: activeMaster?.summary?.unmatchedLabels ?? 0,
        pendingMyntraSync
      },
      filters: {
        brands: brandsList.filter(Boolean).sort(),
        colours: coloursList.filter(Boolean).sort(),
        sizes: sizesList.filter(Boolean).sort()
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/imports/preview (Admin only) - Preview Excel worksheets & validation without modifying DB
router.post('/preview', authenticate, authorizeRoles('admin'), upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Excel file is required' });
    const ext = path.extname(req.file.originalname || '').toLowerCase();
    if (!['.xlsx', '.xls'].includes(ext)) {
      return res.status(400).json({ error: 'Only .xlsx and .xls files are supported for Excel preview.' });
    }

    const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
    const sheets = wb.SheetNames.map((name) => {
      const sheet = wb.Sheets[name];
      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
      const headers = (rows[0] || []).map((h) => String(h || '').trim());
      const sampleRows = rows.slice(1, 11);
      return {
        name,
        rowCount: Math.max(0, rows.length - 1),
        headers,
        sampleRows
      };
    });

    const parsed = parseExcelBuffer(req.file.buffer, req.file.originalname);
    const uniqueStyleIds = new Set(parsed.records.map((r) => r.styleId).filter(Boolean));
    const uniqueSkus = new Set(parsed.records.map((r) => r.skuCode || r.sellerSkuCode).filter(Boolean));
    const missingStyleIds = parsed.records.filter((r) => !r.styleId).length;

    res.json({
      filename: req.file.originalname,
      fileSize: req.file.size,
      sheets,
      validation: {
        totalRows: parsed.records.length,
        uniqueStyles: uniqueStyleIds.size,
        uniqueSkus: uniqueSkus.size,
        missingStyleIds,
        warnings: parsed.errors.length
      }
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// GET /api/imports/products - Active Master Product Listing
router.get('/products', authenticate, async (req, res) => {
  try {
    const { q = '', brand = '', colour = '', size = '', missingImage = '', page = 1, limit = 25 } = req.query;
    const filter = {};
    if (brand) filter.brand = brand;
    if (colour) filter.colour = colour;
    if (size) filter.size = size;
    if (q.trim()) {
      const regex = { $regex: q.trim(), $options: 'i' };
      filter.$or = [
        { styleId: regex },
        { sellerSkuCode: regex },
        { skuCode: regex },
        { styleCode: regex },
        { brand: regex },
        { van: regex }
      ];
    }

    if (missingImage === 'true') {
      const missingStyleIds = await ProductStyle.find({ primaryImage: '' }).distinct('_id');
      filter.styleRef = { $in: missingStyleIds };
    }

    const pageNum = Math.max(1, Number(page) || 1);
    const pageLimit = Math.min(100, Math.max(1, Number(limit) || 25));
    const skip = (pageNum - 1) * pageLimit;

    const [skus, total] = await Promise.all([
      Sku.find(filter)
        .populate('styleRef', 'styleName primaryImage category articleType skuCount')
        .sort({ updatedAt: -1 })
        .skip(skip)
        .limit(pageLimit)
        .lean(),
      Sku.countDocuments(filter)
    ]);

    const styleIds = Array.from(new Set(skus.map((s) => s.styleId).filter(Boolean)));
    const syncDocs = styleIds.length
      ? await ListingSyncItem.find({ styleId: { $in: styleIds } }).lean()
      : [];
    const syncMap = new Map(syncDocs.map((d) => [d.styleId, d]));

    const items = skus.map((sk) => {
      const st = sk.styleRef || {};
      const sync = syncMap.get(sk.styleId);
      const imgUrl = st.primaryImage || sync?.cloudinaryUrls?.[0] || '';
      const hasCloud = Boolean(imgUrl && imgUrl.includes('res.cloudinary.com'));
      return {
        _id: sk._id,
        styleId: sk.styleId || '',
        sellerSkuCode: sk.sellerSkuCode || '',
        skuCode: sk.skuCode || '',
        brand: sk.brand || '',
        styleName: st.styleName || sk.styleCode || '',
        primaryImage: imgUrl,
        colour: sk.colour || '',
        size: sk.size || '',
        totalSku: st.skuCount || 1,
        articleType: st.articleType || '',
        category: st.category || '',
        mrp: sk.mrp || 0,
        cloudinaryStatus: hasCloud ? 'Stored' : imgUrl ? 'Local' : 'Missing',
        syncStatus: sync?.syncStatus || (imgUrl ? 'synced' : 'pending')
      };
    });

    res.json({
      items,
      pagination: {
        total,
        page: pageNum,
        limit: pageLimit,
        pages: Math.max(1, Math.ceil(total / pageLimit))
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/imports/products/export - Export active product listing to Excel
router.get('/products/export', authenticate, async (req, res) => {
  try {
    const { q = '', brand = '', colour = '', size = '' } = req.query;
    const filter = {};
    if (brand) filter.brand = brand;
    if (colour) filter.colour = colour;
    if (size) filter.size = size;
    if (q.trim()) {
      const regex = { $regex: q.trim(), $options: 'i' };
      filter.$or = [{ styleId: regex }, { sellerSkuCode: regex }, { skuCode: regex }, { brand: regex }];
    }

    const skus = await Sku.find(filter)
      .populate('styleRef', 'styleName primaryImage category articleType skuCount')
      .limit(5000)
      .lean();

    const rows = skus.map((sk, idx) => ({
      SerialNo: idx + 1,
      StyleID: sk.styleId,
      SellerSKU: sk.sellerSkuCode,
      SKUCode: sk.skuCode,
      Brand: sk.brand,
      ProductName: sk.styleRef?.styleName || '',
      Category: sk.styleRef?.category || '',
      Colour: sk.colour,
      Size: sk.size,
      MRP: sk.mrp,
      ImageURL: sk.styleRef?.primaryImage || ''
    }));

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, 'ActiveMasterProducts');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Disposition', 'attachment; filename="Active_Master_Products.xlsx"');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buf);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
