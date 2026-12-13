const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const XLSX = require('xlsx');

const LabelTemplate = require('../models/LabelTemplate');
const LotConfig = require('../models/LotConfig');
const PrintJob = require('../models/PrintJob');
const PrinterConfig = require('../models/PrinterConfig');
const Sku = require('../models/Sku');
const { authenticate, authorizeRoles, recordAudit } = require('../middleware/auth');
const { generateBarcodePng, validateBarcodeValue } = require('../services/barcodeService');
const { generateLabelsPdf, generateTsplCommands, generateDarknessTestTspl, generateLabelPng } = require('../services/labelPrintService');

function stripQrElements(elements) {
  if (!Array.isArray(elements)) return elements;
  return elements
    .filter((el) => el && el.type !== 'qrcode')
    .map((el) => {
      const cleaned = { ...el };
      delete cleaned.qrData;
      delete cleaned.qrSize;
      delete cleaned.qrX;
      delete cleaned.qrY;
      delete cleaned.qrUrl;
      return cleaned;
    });
}
function resolveSkuStyleId(skuLike = {}) {
  const candidates = [
    skuLike.styleId,
    skuLike.styleRef?.styleId,
    skuLike.styleCode,
    skuLike.styleRef?.styleCode
  ];
  for (const c of candidates) {
    const val = String(c || '').trim();
    if (val) return val;
  }
  return '';
}

const { listSystemPrinters, printImagesViaWindowsDriver, sendRawToWindowsPrinter } = require('../services/windowsPrinterService');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

// GET /api/labels/lots
router.get('/lots', authenticate, async (req, res) => {
  try {
    let cfg = await LotConfig.findOne({ key: 'default' }).lean();
    if (!cfg) {
      cfg = await LotConfig.create({ key: 'default' });
    }
    res.json({
      lNumbers: cfg.lNumbers || ['L-111', 'L-112', 'L-113'],
      recentLots: cfg.recentLots || [],
      lastCode13: cfg.lastCode13 || '1234567890123',
      lastLotNumber: cfg.lastLotNumber || ''
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/labels/lots
router.put('/lots', authenticate, authorizeRoles('admin', 'operator'), async (req, res) => {
  try {
    const { lNumbers, recentLots, lastCode13, lastLotNumber } = req.body;
    const update = {};
    if (Array.isArray(lNumbers)) update.lNumbers = [...new Set(lNumbers.map((s) => String(s).trim()).filter(Boolean))];
    if (Array.isArray(recentLots)) update.recentLots = [...new Set(recentLots.map((s) => String(s).trim()).filter(Boolean))].slice(0, 30);
    if (lastCode13 !== undefined) update.lastCode13 = String(lastCode13).trim();
    if (lastLotNumber !== undefined) update.lastLotNumber = String(lastLotNumber).trim();

    const cfg = await LotConfig.findOneAndUpdate(
      { key: 'default' },
      { $set: update },
      { new: true, upsert: true }
    ).lean();
    res.json({
      lNumbers: cfg.lNumbers,
      recentLots: cfg.recentLots,
      lastCode13: cfg.lastCode13,
      lastLotNumber: cfg.lastLotNumber
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// GET /api/labels/templates
router.get('/templates', authenticate, async (req, res) => {
  try {
    const { brand, category, styleCode, matchStatus, isCustom, q, page = 1, limit = 30 } = req.query;
    const filter = {};
    if (brand) filter.brand = brand;
    if (category) filter.category = category;
    if (styleCode) filter.styleCode = { $regex: styleCode, $options: 'i' };
    if (matchStatus) filter.matchStatus = matchStatus;
    if (isCustom === 'true') filter.isCustom = true;
    if (isCustom === 'false') filter.isCustom = false;
    if (q) {
      filter.$or = [
        { templateName: { $regex: q, $options: 'i' } },
        { styleCode: { $regex: q, $options: 'i' } },
        { skuCode: { $regex: q, $options: 'i' } },
        { brand: { $regex: q, $options: 'i' } }
      ];
    }

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 30));

    const [templates, total] = await Promise.all([
      LabelTemplate.find(filter).sort({ isDefault: -1, isCustom: -1, createdAt: -1 }).skip((pageNum - 1) * limitNum).limit(limitNum).lean(),
      LabelTemplate.countDocuments(filter)
    ]);

    res.json({
      templates,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/labels/lots
router.get('/lots', authenticate, async (req, res) => {
  try {
    let cfg = await LotConfig.findOne({ key: 'default' }).lean();
    if (!cfg) {
      cfg = await LotConfig.create({ key: 'default' });
    }
    res.json({
      lNumbers: cfg.lNumbers || ['L-111', 'L-112', 'L-113'],
      recentLots: cfg.recentLots || [],
      lastCode13: cfg.lastCode13 || '1234567890123',
      lastLotNumber: cfg.lastLotNumber || ''
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/labels/lots
router.put('/lots', authenticate, authorizeRoles('admin', 'operator'), async (req, res) => {
  try {
    const { lNumbers, recentLots, lastCode13, lastLotNumber } = req.body;
    const update = {};
    if (Array.isArray(lNumbers)) update.lNumbers = [...new Set(lNumbers.map((s) => String(s).trim()).filter(Boolean))];
    if (Array.isArray(recentLots)) update.recentLots = [...new Set(recentLots.map((s) => String(s).trim()).filter(Boolean))].slice(0, 30);
    if (lastCode13 !== undefined) update.lastCode13 = String(lastCode13).trim();
    if (lastLotNumber !== undefined) update.lastLotNumber = String(lastLotNumber).trim();

    const cfg = await LotConfig.findOneAndUpdate(
      { key: 'default' },
      { $set: update },
      { new: true, upsert: true }
    ).lean();
    res.json({
      lNumbers: cfg.lNumbers,
      recentLots: cfg.recentLots,
      lastCode13: cfg.lastCode13,
      lastLotNumber: cfg.lastLotNumber
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// GET /api/labels/templates/:id
router.get('/templates/:id', authenticate, async (req, res) => {
  const tpl = await LabelTemplate.findById(req.params.id).lean();
  if (!tpl) return res.status(404).json({ error: 'Template not found' });
  tpl.elements = stripQrElements(tpl.elements);
  res.json({ template: tpl });
});

// GET /api/labels/lots
router.get('/lots', authenticate, async (req, res) => {
  try {
    let cfg = await LotConfig.findOne({ key: 'default' }).lean();
    if (!cfg) {
      cfg = await LotConfig.create({ key: 'default' });
    }
    res.json({
      lNumbers: cfg.lNumbers || ['L-111', 'L-112', 'L-113'],
      recentLots: cfg.recentLots || [],
      lastCode13: cfg.lastCode13 || '1234567890123',
      lastLotNumber: cfg.lastLotNumber || ''
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/labels/lots
router.put('/lots', authenticate, authorizeRoles('admin', 'operator'), async (req, res) => {
  try {
    const { lNumbers, recentLots, lastCode13, lastLotNumber } = req.body;
    const update = {};
    if (Array.isArray(lNumbers)) update.lNumbers = [...new Set(lNumbers.map((s) => String(s).trim()).filter(Boolean))];
    if (Array.isArray(recentLots)) update.recentLots = [...new Set(recentLots.map((s) => String(s).trim()).filter(Boolean))].slice(0, 30);
    if (lastCode13 !== undefined) update.lastCode13 = String(lastCode13).trim();
    if (lastLotNumber !== undefined) update.lastLotNumber = String(lastLotNumber).trim();

    const cfg = await LotConfig.findOneAndUpdate(
      { key: 'default' },
      { $set: update },
      { new: true, upsert: true }
    ).lean();
    res.json({
      lNumbers: cfg.lNumbers,
      recentLots: cfg.recentLots,
      lastCode13: cfg.lastCode13,
      lastLotNumber: cfg.lastLotNumber
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// GET /api/labels/templates/:id/download-lsdx
router.get('/templates/:id/download-lsdx', authenticate, async (req, res) => {
  const tpl = await LabelTemplate.findById(req.params.id);
  if (!tpl || !tpl.lsdxStoredPath || !fs.existsSync(tpl.lsdxStoredPath)) {
    return res.status(404).json({ error: 'Original LSDX file not available for this template' });
  }
  const filename = path.basename(tpl.originalLsdxPath || `${tpl.templateName}.lsdx`);
  res.download(tpl.lsdxStoredPath, filename);
});

// POST /api/labels/templates (Admin only)
router.post('/templates', authenticate, authorizeRoles('admin'), async (req, res) => {
  try {
    if (req.body.isDefault) {
      await LabelTemplate.updateMany({}, { $set: { isDefault: false } });
    }
    const payload = {
      ...req.body,
      elements: stripQrElements(req.body.elements),
      isCustom: true,
      compatibilityMode: 'custom_canvas',
      matchStatus: 'custom'
    };
    const created = await LabelTemplate.create(payload);
    await recordAudit(req, 'CREATE_LABEL_TEMPLATE', 'LabelTemplate', created._id, { name: created.templateName });
    res.status(201).json({ template: created });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// PATCH /api/labels/templates/:id (Admin only)
router.patch('/templates/:id', authenticate, authorizeRoles('admin'), async (req, res) => {
  try {
    if (req.body.isDefault) {
      await LabelTemplate.updateMany({ _id: { $ne: req.params.id } }, { $set: { isDefault: false } });
    }
    const patch = { ...req.body };
    if (Array.isArray(patch.elements)) {
      patch.elements = stripQrElements(patch.elements);
    }
    const updated = await LabelTemplate.findByIdAndUpdate(req.params.id, { $set: patch }, { new: true });
    if (!updated) return res.status(404).json({ error: 'Template not found' });
    await recordAudit(req, 'UPDATE_LABEL_TEMPLATE', 'LabelTemplate', updated._id, { name: updated.templateName });
    res.json({ template: updated });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// GET /api/labels/barcode?value=...&type=CODE128
router.get('/barcode', authenticate, async (req, res) => {
  try {
    const { value = '', type = 'CODE128', includeText = 'true' } = req.query;
    const check = validateBarcodeValue(value, type);
    if (!check.valid) {
      return res.status(400).json({ error: check.error });
    }
    const png = await generateBarcodePng(check.value, check.type, {
      includeText: includeText !== 'false'
    });
    res.setHeader('Content-Type', 'image/png');
    res.send(png);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// POST /api/labels/validate-barcode
router.post('/validate-barcode', authenticate, (req, res) => {
  const { value, type } = req.body;
  res.json(validateBarcodeValue(value, type));
});

// POST /api/labels/print (Admin or Operator)
router.post('/print', authenticate, authorizeRoles('admin', 'operator'), async (req, res) => {
  try {
    const {
      items = [],
      templateId,
      printerId,
      outputFormat = 'pdf',
      isTestPrint = false,
      copies = 1,
      rotate180 = false,
      printToFile = false,
      labelCode = '',
      elements = null,
      labelWidthMm = null,
      labelHeightMm = null,
      directPrint = false,
      systemPrinterName = '',
      darknessTest = false,
      densityLevels = [10, 12, 14, 15],
      darkness = null,
      speed = null,
      tsplRawPrint = false,
      code13 = '',
      lotNumber = '',
      mfdBy = ''
    } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'At least one SKU item is required for printing' });
    }
    const cleanCode13 = String(code13 || '').trim();
    if (cleanCode13 && !/^\d{13}$/.test(cleanCode13)) {
      return res.status(400).json({ error: '13-digit code must contain exactly 13 numeric digits' });
    }
    const cleanLotNumber = String(lotNumber || '').trim();

    const baseTemplate = templateId
      ? await LabelTemplate.findById(templateId).lean()
      : await LabelTemplate.findOne({ isDefault: true }).lean();

    const template = {
      ...(baseTemplate || {}),
      ...(labelWidthMm ? { labelWidthMm: Number(labelWidthMm) } : {}),
      ...(labelHeightMm ? { labelHeightMm: Number(labelHeightMm) } : {}),
      ...(Array.isArray(elements) && elements.length > 0 ? { elements } : {})
    };

    const basePrinter = printerId
      ? await PrinterConfig.findById(printerId).lean()
      : await PrinterConfig.findOne({ isDefault: true }).lean();

    const printer = {
      ...(basePrinter || {}),
      resolutionDpi: basePrinter?.resolutionDpi || 203,
      darkness: darkness !== null && darkness !== undefined ? Number(darkness) : (basePrinter?.darkness ?? 20),
      speed: speed !== null && speed !== undefined ? Number(speed) : (basePrinter?.speed ?? 15)
    };

    // Enrich items from MongoDB SKUs if skuId/skuRef provided
    const enrichedItems = [];
    for (const item of items) {
      let skuDoc = null;
      if (item.skuRef) {
        skuDoc = await Sku.findById(item.skuRef).populate('styleRef', 'styleName articleType styleId styleCode').lean();
      } else if (item.skuCode) {
        skuDoc = await Sku.findOne({ $or: [{ skuCode: item.skuCode }, { sellerSkuCode: item.skuCode }] })
          .populate('styleRef', 'styleName articleType styleId styleCode').lean();
      }
      const resolvedStyleId = resolveSkuStyleId({
        ...item,
        ...(skuDoc || {}),
        styleId: item.styleId || skuDoc?.styleId || skuDoc?.styleRef?.styleId || ''
      });
      enrichedItems.push({
        skuRef: skuDoc?._id || item.skuRef,
        skuCode: skuDoc?.skuCode || item.skuCode || '',
        sellerSkuCode: skuDoc?.sellerSkuCode || item.sellerSkuCode || '',
        styleCode: skuDoc?.styleCode || item.styleCode || '',
        styleId: resolvedStyleId,
        styleName: skuDoc?.styleRef?.styleName || item.styleName || '',
        brand: skuDoc?.brand || item.brand || '',
        articleType: skuDoc?.styleRef?.articleType || item.articleType || '',
        colour: skuDoc?.colour || item.colour || '',
        size: skuDoc?.size || item.size || '',
        mrp: skuDoc?.mrp ?? item.mrp ?? 0,
        barcodeValue: skuDoc?.barcodeValue || item.barcodeValue || skuDoc?.skuCode || item.skuCode || '',
        barcodeType: item.barcodeType || skuDoc?.barcodeType || 'CODE128',
        quantity: Math.max(1, Number(item.quantity) || 1),
        mfdBy: item.mfdBy || mfdBy || ''
      });
    }

    const printableItems = enrichedItems;

    const copyCount = Math.max(1, Number(copies) || 1);
    const totalLabels = printableItems.reduce((acc, it) => acc + it.quantity * copyCount, 0);
    const jobNumber = `PRT-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const pdfFilename = `${jobNumber}.pdf`;
    const pdfPath = path.resolve(__dirname, '../uploads/prints', pdfFilename);

    const now = new Date();
    const yearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const dateStr = `${yearMonth}-${String(now.getDate()).padStart(2, '0')}`;
    const categoryCode = String(labelCode || 'RK').trim().toUpperCase() || 'RK';

    const job = await PrintJob.create({
      jobNumber,
      status: 'printing',
      printerId: printer?._id,
      printerName: printer?.name || 'TSC TSPL-N (203 dpi)',
      templateId: template?._id,
      templateName: template?.templateName || 'HANUMAN FASHION 70x50mm Horizontal',
      items: printableItems,
      totalSkus: printableItems.length,
      totalLabels,
      outputFormat,
      isTestPrint,
      categoryCode,
      lotNumber: cleanLotNumber,
      yearMonth,
      dateStr,
      createdBy: req.user.username
    });

    const printOpts = { rotate180, copies: copyCount, labelCode, code13: cleanCode13, lotNumber: cleanLotNumber, mfdBy: String(mfdBy || '').trim() };
    await generateLabelsPdf(printableItems, template, printer, pdfPath, printOpts);
    const tsplResult = darknessTest
      ? await generateDarknessTestTspl(printableItems[0], template, printer, { ...printOpts, densityLevels })
      : await generateTsplCommands(printableItems, template, printer, printOpts);

    const tsplBuffer = tsplResult.buffer;
    const tsplCommands = tsplResult.previewText;

    const tsplFilename = `${jobNumber}.prn`;
    const tsplPath = path.resolve(__dirname, '../uploads/prints', tsplFilename);
    fs.writeFileSync(tsplPath, tsplBuffer);

    let directPrintResult = null;
    if (directPrint) {
      const sysPrinters = await listSystemPrinters();
      let targetPrinter = sysPrinters.find((p) => p.Name === systemPrinterName);
      if (!targetPrinter || /^WSD-/i.test(String(targetPrinter.PortName || ''))) {
        targetPrinter = sysPrinters.find(
          (p) => /TVSE|TSC|TSPL|ZENPERT/i.test(p.Name || p.DriverName) && /^\d{1,3}(\.\d{1,3}){3}$|^USB/i.test(String(p.PortName || '').trim())
        ) || targetPrinter;
      }
      if (!targetPrinter) {
        return res.status(400).json({ error: `Windows printer not found: ${systemPrinterName || 'None'}` });
      }

      if (tsplRawPrint || darknessTest) {
        await sendRawToWindowsPrinter(targetPrinter.Name, tsplBuffer);
      } else {
        const pngPaths = [];
        for (let i = 0; i < printableItems.length; i++) {
          const it = printableItems[i];
          const pngPath = path.resolve(__dirname, '../uploads/prints', `${jobNumber}_${i}.png`);
          await generateLabelPng(it, template, pngPath, { rotate180, labelCode, code13: cleanCode13, lotNumber: cleanLotNumber });
          const itemQty = Math.max(1, Number(it.quantity) || 1);
          for (let q = 0; q < itemQty; q++) {
            pngPaths.push(pngPath);
          }
        }
        await printImagesViaWindowsDriver(targetPrinter.Name, pngPaths, {
          widthMm: template.labelWidthMm || 70,
          heightMm: template.labelHeightMm || 50,
          copies: copyCount,
          rotate180
        });
      }
      directPrintResult = { sent: true, printer: targetPrinter.Name, port: targetPrinter.PortName };
    }

    job.status = 'completed';
    job.pdfUrl = `/uploads/prints/${pdfFilename}`;
    job.tsplCommands = tsplCommands;
    job.completedAt = new Date();
    await job.save();

    const io = req.app.get('io');
    if (io) io.emit('print:update', { job });

    await recordAudit(req, isTestPrint ? 'TEST_PRINT' : 'PRINT_LABELS', 'PrintJob', job._id, {
      jobNumber,
      totalSkus: enrichedItems.length,
      totalLabels,
      copies: copyCount,
      rotate180,
      printToFile,
      directPrint,
      systemPrinterName
    });

    res.status(201).json({
      job,
      tsplDownloadUrl: `/uploads/prints/${tsplFilename}`,
      directPrintResult
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/labels/print-jobs
router.get('/print-jobs', authenticate, async (req, res) => {
  const { status, limit = 50 } = req.query;
  const filter = status ? { status } : {};
  const jobs = await PrintJob.find(filter).sort({ createdAt: -1 }).limit(Number(limit) || 50).lean();
  res.json({ jobs });
});

// POST /api/labels/print-jobs/:id/reprint
router.post('/print-jobs/:id/reprint', authenticate, authorizeRoles('admin', 'operator'), async (req, res) => {
  try {
    const oldJob = await PrintJob.findById(req.params.id).lean();
    if (!oldJob) return res.status(404).json({ error: 'Print job not found' });

    const template = oldJob.templateId ? await LabelTemplate.findById(oldJob.templateId).lean() : null;
    const printer = oldJob.printerId ? await PrinterConfig.findById(oldJob.printerId).lean() : null;

    const jobNumber = `PRT-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const pdfFilename = `${jobNumber}.pdf`;
    const pdfPath = path.resolve(__dirname, '../uploads/prints', pdfFilename);

    await generateLabelsPdf(oldJob.items, template, printer, pdfPath);

    const newJob = await PrintJob.create({
      jobNumber,
      status: 'completed',
      printerId: oldJob.printerId,
      printerName: oldJob.printerName,
      templateId: oldJob.templateId,
      templateName: oldJob.templateName,
      items: oldJob.items,
      totalSkus: oldJob.totalSkus,
      totalLabels: oldJob.totalLabels,
      outputFormat: oldJob.outputFormat,
      pdfUrl: `/uploads/prints/${pdfFilename}`,
      tsplCommands: oldJob.tsplCommands,
      createdBy: req.user.username,
      completedAt: new Date()
    });

    await recordAudit(req, 'REPRINT_JOB', 'PrintJob', newJob._id, { originalJob: oldJob.jobNumber });
    res.status(201).json({ job: newJob });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/labels/print-jobs/:id/cancel
router.patch('/print-jobs/:id/cancel', authenticate, authorizeRoles('admin', 'operator'), async (req, res) => {
  const job = await PrintJob.findByIdAndUpdate(req.params.id, { $set: { status: 'cancelled' } }, { new: true });
  if (!job) return res.status(404).json({ error: 'Print job not found' });
  res.json({ job });
});

// GET /api/labels/bulk-excel-template
router.get('/bulk-excel-template', authenticate, (req, res) => {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet([
    { skuCode: 'RDSTTRSR152253771', quantity: 10 },
    { skuCode: 'RELGSHOR81642622', quantity: 5 }
  ]);
  XLSX.utils.book_append_sheet(wb, ws, 'BulkPrintSKUs');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Disposition', 'attachment; filename="threadstock_bulk_print_template.xlsx"');
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.send(buf);
});

// POST /api/labels/bulk-excel-validate
router.post('/bulk-excel-validate', authenticate, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Excel file is required' });
    const wb = XLSX.read(req.file.buffer, { type: 'buffer' });

    const CODE_KEYS = ['skucode', 'sku', 'sellerskucode', 'sellersku', 'van', 'skuid', 'barcode', 'ean', 'barcodevalue'];
    const QTY_KEYS = ['quantity', 'qty', 'copies', 'count', 'pieces', 'pcs', 'nos', 'labels', 'printqty', 'printquantity', 'totalqty'];

    const matchedMap = new Map();
    const unmatched = [];
    let totalRows = 0;

    for (const sheetName of wb.SheetNames) {
      const sheet = wb.Sheets[sheetName];
      if (!sheet) continue;
      const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
      totalRows += rows.length;

      for (const row of rows) {
        const normEntries = Object.entries(row).map(([k, v]) => [
          String(k || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ''),
          v
        ]);
        const normMap = Object.fromEntries(normEntries);

        let code = '';
        for (const ck of CODE_KEYS) {
          const val = String(normMap[ck] ?? '').trim();
          if (val && !['null', 'undefined', 'n/a'].includes(val.toLowerCase())) {
            code = val;
            break;
          }
        }
        if (!code) {
          const fallbackCode = String(Object.values(row)[0] ?? '').trim();
          if (fallbackCode && !['null', 'undefined', 'n/a'].includes(fallbackCode.toLowerCase())) {
            code = fallbackCode;
          }
        }
        if (!code) continue;

        let rawQty = null;
        for (const qk of QTY_KEYS) {
          if (normMap[qk] !== undefined && normMap[qk] !== '') {
            const parsedNum = Number(String(normMap[qk]).replace(/[^0-9.]/g, ''));
            if (Number.isFinite(parsedNum) && parsedNum > 0) {
              rawQty = Math.round(parsedNum);
              break;
            }
          }
        }
        if (rawQty === null) {
          // Fallback: check any numeric cell in the row (excluding the code column itself)
          for (const [, val] of normEntries) {
            if (String(val).trim() === code) continue;
            const n = Number(val);
            if (Number.isFinite(n) && n >= 1 && n <= 100000) {
              rawQty = Math.round(n);
              break;
            }
          }
        }
        const qty = Math.max(1, rawQty || 1);

        const escaped = code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const ciRegex = new RegExp(`^${escaped}$`, 'i');
        const sku = await Sku.findOne({
          $or: [
            { skuCode: code },
            { sellerSkuCode: code },
            { skuId: code },
            { van: code },
            { barcodeValue: code },
            { skuCode: ciRegex },
            { sellerSkuCode: ciRegex },
            { van: ciRegex },
            { barcodeValue: ciRegex }
          ]
        }).populate('styleRef', 'styleName articleType styleId styleCode').lean();

        if (sku) {
          const key = String(sku._id);
          if (matchedMap.has(key)) {
            matchedMap.get(key).quantity += qty;
          } else {
            matchedMap.set(key, {
              ...sku,
              styleName: sku.styleRef?.styleName || '',
              articleType: sku.styleRef?.articleType || '',
              quantity: qty
            });
          }
        } else {
          unmatched.push({ skuCode: code, quantity: qty, reason: 'SKU not found in MongoDB' });
        }
      }
    }

    res.json({ matched: Array.from(matchedMap.values()), unmatched, totalRows });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

const STATEMENT_CATEGORIES = ['RK', 'SL', 'NS', 'JM', 'GR', 'OL'];

async function buildCategoryStatement({ category = 'ALL', month, year, date }) {
  const now = new Date();
  const targetYear = Number(year) || now.getFullYear();
  const targetMonth = Number(month) || now.getMonth() + 1;
  const yearMonth = `${targetYear}-${String(targetMonth).padStart(2, '0')}`;
  const currentYearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  const periodStatus =
    yearMonth < currentYearMonth
      ? 'CLOSED'
      : yearMonth === currentYearMonth
      ? 'ACTIVE'
      : 'UPCOMING';

  const startOfMonth = new Date(targetYear, targetMonth - 1, 1, 0, 0, 0, 0);
  const endOfMonth = new Date(targetYear, targetMonth, 1, 0, 0, 0, 0);

  const query = {
    status: 'completed',
    isTestPrint: { $ne: true },
    $or: [
      { yearMonth },
      { yearMonth: { $in: ['', null] }, createdAt: { $gte: startOfMonth, $lt: endOfMonth } }
    ]
  };

  const jobs = await PrintJob.find(query).sort({ createdAt: -1 }).lean();

  const summaryMap = new Map(
    STATEMENT_CATEGORIES.map((c) => [
      c,
      { category: c, totalLabels: 0, totalSkus: 0, jobCount: 0, periodStatus }
    ])
  );

  const dailyMap = new Map();
  const entries = [];

  for (const job of jobs) {
    const cat = String(job.categoryCode || 'RK').trim().toUpperCase();
    const d = job.createdAt ? new Date(job.createdAt) : new Date();
    const jobDateStr =
      job.dateStr ||
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    if (date && jobDateStr !== date) continue;

    if (summaryMap.has(cat)) {
      const s = summaryMap.get(cat);
      s.totalLabels += Number(job.totalLabels) || 0;
      s.totalSkus += Number(job.totalSkus) || 0;
      s.jobCount += 1;
    }

    if (category && category !== 'ALL' && cat !== category.toUpperCase()) {
      continue;
    }

    const dailyKey = `${jobDateStr}::${cat}`;
    if (!dailyMap.has(dailyKey)) {
      dailyMap.set(dailyKey, {
        date: jobDateStr,
        category: cat,
        totalLabels: 0,
        totalSkus: 0,
        jobCount: 0
      });
    }
    const dayObj = dailyMap.get(dailyKey);
    dayObj.totalLabels += Number(job.totalLabels) || 0;
    dayObj.totalSkus += Number(job.totalSkus) || 0;
    dayObj.jobCount += 1;

    for (const item of job.items || []) {
      entries.push({
        date: jobDateStr,
        category: cat,
        jobNumber: job.jobNumber,
        lotNumber: job.lotNumber || '',
        brand: item.brand || '',
        styleCode: item.styleCode || '',
        skuCode: item.skuCode || '',
        sellerSkuCode: item.sellerSkuCode || '',
        colour: item.colour || '',
        size: item.size || '',
        mrp: item.mrp || 0,
        quantity: Number(item.quantity) || 1
      });
    }
  }

  return {
    yearMonth,
    month: targetMonth,
    year: targetYear,
    date: date || '',
    category: category || 'ALL',
    periodStatus,
    categories: STATEMENT_CATEGORIES,
    summaryByCategory: Array.from(summaryMap.values()),
    dailyTotals: Array.from(dailyMap.values()).sort((a, b) => b.date.localeCompare(a.date)),
    entries,
    totalLabels: entries.reduce((acc, e) => acc + e.quantity, 0)
  };
}

// GET /api/labels/statements
router.get('/statements', authenticate, async (req, res) => {
  try {
    const { category = 'ALL', month, year, date } = req.query;
    const data = await buildCategoryStatement({ category, month, year, date });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/labels/statements/download
router.get('/statements/download', authenticate, async (req, res) => {
  try {
    const { category = 'ALL', month, year, date } = req.query;
    const data = await buildCategoryStatement({ category, month, year, date });

    const wb = XLSX.utils.book_new();
    const cats = data.categories || ['RK', 'SL', 'NS', 'JM', 'GR', 'OL'];
    const uniqueSkuCodes = Array.from(new Set(data.entries.map((e) => String(e.skuCode || '').trim()).filter(Boolean)));
    const skuDocsForVan = uniqueSkuCodes.length > 0
      ? await Sku.find({ skuCode: { $in: uniqueSkuCodes } }).select('skuCode van').lean()
      : [];
    const vanBySkuCode = new Map(skuDocsForVan.map((s) => [String(s.skuCode || '').trim(), String(s.van || '').trim()]));

    const groupedMap = new Map();

    for (const e of data.entries) {
      const skuKey = String(e.skuCode || '').trim() || '-';
      const colKey = String(e.colour || '').trim() || '-';
      const mapKey = `${skuKey}||${colKey}`;
      if (!groupedMap.has(mapKey)) {
        const row = {
          'SKU Code': skuKey,
          VAN: vanBySkuCode.get(skuKey) || '',
          Colour: colKey
        };
        for (const c of cats) row[c] = 0;
        row.Total = 0;
        groupedMap.set(mapKey, row);
      }
      const row = groupedMap.get(mapKey);
      const qty = Number(e.quantity) || 1;
      if (cats.includes(e.category)) {
        row[e.category] += qty;
      } else {
        row[e.category] = (row[e.category] || 0) + qty;
      }
      row.Total += qty;
    }

    const statementRows = Array.from(groupedMap.values()).sort((a, b) =>
      a['SKU Code'].localeCompare(b['SKU Code']) || a.Colour.localeCompare(b.Colour)
    );
    const statementSheet = XLSX.utils.json_to_sheet(
      statementRows.length > 0
        ? statementRows
        : [
            {
              'SKU Code': '',
              VAN: '',
              Colour: '',
              ...Object.fromEntries(cats.map((c) => [c, 0])),
              Total: 0
            }
          ]
    );
    XLSX.utils.book_append_sheet(wb, statementSheet, `Statement ${data.yearMonth}`);

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const filename = `Statement_${data.category}_${data.yearMonth}${data.date ? '_' + data.date : ''}.xlsx`;
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buf);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
