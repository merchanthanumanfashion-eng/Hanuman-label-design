const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');
const Sku = require('../models/Sku');
const LabelTemplate = require('../models/LabelTemplate');
const PrinterConfig = require('../models/PrinterConfig');
const PrintJob = require('../models/PrintJob');
const AuditLog = require('../models/AuditLog');
const { validateBarcodeValue, generateBarcodePngBuffer } = require('../services/barcodeService');
const { generateLabelsPdfBuffer, generateTsplCommands } = require('../services/pdfLabelService');
const env = require('../config/env');

async function generateBarcodePreview(req, res, next) {
  try {
    const { type = 'CODE128', value = '' } = req.query;
    const validation = validateBarcodeValue(type, value);
    if (!validation.valid) {
      return res.status(400).json({ error: validation.error });
    }
    const pngBuffer = await generateBarcodePngBuffer(type, validation.value);
    res.setHeader('Content-Type', 'image/png');
    res.send(pngBuffer);
  } catch (err) {
    next(err);
  }
}

async function listPrinters(req, res, next) {
  try {
    const printers = await PrinterConfig.find().sort({ isDefault: -1, name: 1 }).lean();
    res.json({ printers });
  } catch (err) {
    next(err);
  }
}

async function savePrinter(req, res, next) {
  try {
    const { _id, ...data } = req.body;
    if (data.isDefault) {
      await PrinterConfig.updateMany({}, { isDefault: false });
    }
    const printer = _id
      ? await PrinterConfig.findByIdAndUpdate(_id, data, { new: true })
      : await PrinterConfig.create(data);
    res.json({ printer });
  } catch (err) {
    next(err);
  }
}

async function createPrintJob(req, res, next) {
  try {
    const { items = [], templateId, printerId, jobType = 'single', outputMode = 'pdf', brandName = '' } = req.body;
    if (!items.length) return res.status(400).json({ error: 'At least one SKU item is required to print' });

    const [template, printerConfig] = await Promise.all([
      templateId ? LabelTemplate.findById(templateId).lean() : LabelTemplate.findOne({ isDefault: true }).lean(),
      printerId ? PrinterConfig.findById(printerId).lean() : PrinterConfig.findOne({ isDefault: true }).lean(),
    ]);

    const totalLabels = items.reduce((acc, it) => acc + Math.max(1, Number(it.quantity) || 1), 0);
    const jobCode = `PJ-${Date.now().toString(36).toUpperCase()}`;

    const job = await PrintJob.create({
      jobCode,
      jobType,
      brandName: brandName || items[0]?.brandName || '',
      templateRef: template?._id || null,
      templateName: template?.templateName || 'Default 70x50',
      printerConfigRef: printerConfig?._id || null,
      printerName: printerConfig?.name || 'Browser PDF',
      outputMode,
      items,
      totalSkus: items.length,
      totalLabels,
      status: 'printing',
      printedBy: req.user?.email || 'operator',
    });

    const io = req.app.get('io');
    if (io) io.emit('print:progress', { jobId: job._id, jobCode, status: 'printing', totalLabels });

    try {
      const printDir = path.join(env.uploadDir, 'print-jobs');
      if (!fs.existsSync(printDir)) fs.mkdirSync(printDir, { recursive: true });

      const pdfBuffer = await generateLabelsPdfBuffer({ items, template, printerConfig });
      const pdfFile = `${jobCode}.pdf`;
      fs.writeFileSync(path.join(printDir, pdfFile), pdfBuffer);

      const tspl = generateTsplCommands({ items, template, printerConfig });

      job.pdfUrl = `/uploads/print-jobs/${pdfFile}`;
      job.tsplCommands = tspl;
      job.status = 'completed';
      job.completedAt = new Date();
      await job.save();

      await AuditLog.create({
        actor: req.user?.email || 'operator',
        actorRole: req.user?.role || 'operator',
        action: 'PRINT_JOB_COMPLETED',
        entityType: 'PrintJob',
        entityId: String(job._id),
        details: { jobCode, totalSkus: items.length, totalLabels, outputMode },
      });

      if (io) io.emit('print:progress', { jobId: job._id, jobCode, status: 'completed', pdfUrl: job.pdfUrl });

      res.status(201).json({ job });
    } catch (err) {
      job.status = 'failed';
      job.errorMessage = err.message;
      await job.save();
      if (io) io.emit('print:progress', { jobId: job._id, jobCode, status: 'failed', error: err.message });
      throw err;
    }
  } catch (err) {
    next(err);
  }
}

async function listPrintJobs(req, res, next) {
  try {
    const jobs = await PrintJob.find().sort({ createdAt: -1 }).limit(100).lean();
    res.json({ jobs });
  } catch (err) {
    next(err);
  }
}

async function cancelPrintJob(req, res, next) {
  try {
    const job = await PrintJob.findByIdAndUpdate(req.params.id, { status: 'cancelled' }, { new: true });
    if (!job) return res.status(404).json({ error: 'Print job not found' });
    res.json({ job });
  } catch (err) {
    next(err);
  }
}

async function validateBulkExcel(req, res, next) {
  try {
    if (!req.file) return res.status(400).json({ error: 'Excel file is required' });
    const wb = XLSX.readFile(req.file.path);
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });

    const matched = [];
    const unmatched = [];

    for (const row of rows) {
      const code = String(row.skuCode || row['SKU Code'] || row.sellerSkuCode || row['Seller SKU'] || Object.values(row)[0] || '').trim();
      const qty = Math.max(1, parseInt(row.quantity || row.Quantity || row.qty || row.Qty || Object.values(row)[1] || 1, 10) || 1);
      if (!code) continue;

      const sku = await Sku.findOne({
        $or: [{ skuCode: new RegExp(`^${code}$`, 'i') }, { sellerSkuCode: new RegExp(`^${code}$`, 'i') }],
      })
        .populate('styleRef', 'articleType styleName')
        .lean();

      if (sku) {
        matched.push({
          skuRef: sku._id,
          skuCode: sku.skuCode,
          sellerSkuCode: sku.sellerSkuCode,
          styleId: sku.styleId,
          brandName: sku.brandName,
          articleType: sku.styleRef?.articleType || '',
          colour: sku.colour,
          size: sku.size,
          mrp: sku.mrp,
          barcodeValue: sku.barcodeValue || sku.skuCode,
          barcodeType: sku.barcodeType || 'CODE128',
          quantity: qty,
        });
      } else {
        unmatched.push({ code, quantity: qty, reason: 'SKU not found in MongoDB' });
      }
    }

    fs.unlink(req.file.path, () => {});
    res.json({ matched, unmatched });
  } catch (err) {
    next(err);
  }
}

async function downloadBulkTemplate(_req, res) {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ['SKU Code', 'Quantity'],
    ['RDSTTRSR152253771', 10],
    ['RELGTRSR76762058', 5],
  ]);
  XLSX.utils.book_append_sheet(wb, ws, 'BulkPrint');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Disposition', 'attachment; filename="hanuman_bulk_print_template.xlsx"');
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.send(buf);
}

module.exports = {
  generateBarcodePreview,
  listPrinters,
  savePrinter,
  createPrintJob,
  listPrintJobs,
  cancelPrintJob,
  validateBulkExcel,
  downloadBulkTemplate,
};
