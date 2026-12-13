const mongoose = require('mongoose');

const printJobSchema = new mongoose.Schema({
  jobNumber: { type: String, required: true, unique: true },
  status: {
    type: String,
    enum: ['queued', 'printing', 'completed', 'failed', 'cancelled'],
    default: 'queued',
    index: true
  },
  printerId: { type: mongoose.Schema.Types.ObjectId, ref: 'PrinterConfig' },
  printerName: { type: String, default: 'TSC TSPL-N (203 dpi)' },
  templateId: { type: mongoose.Schema.Types.ObjectId, ref: 'LabelTemplate' },
  templateName: { type: String, default: 'Default Retail Hangtag' },
  items: [{
    skuRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Sku' },
    skuCode: String,
    sellerSkuCode: String,
    styleCode: String,
    styleName: String,
    brand: String,
    articleType: String,
    colour: String,
    size: String,
    mrp: Number,
    barcodeValue: String,
    barcodeType: String,
    quantity: { type: Number, default: 1 }
  }],
  totalSkus: { type: Number, default: 0 },
  totalLabels: { type: Number, default: 0 },
  outputFormat: { type: String, enum: ['pdf', 'tspl', 'browser'], default: 'pdf' },
  pdfUrl: { type: String, default: '' },
  tsplCommands: { type: String, default: '' },
  isTestPrint: { type: Boolean, default: false },
  categoryCode: { type: String, default: 'RK', index: true },
  lotNumber: { type: String, default: '' },
  yearMonth: { type: String, default: '', index: true },
  dateStr: { type: String, default: '', index: true },
  createdBy: { type: String, default: 'system' },
  completedAt: { type: Date },
  errorMessage: { type: String, default: '' }
}, { timestamps: true });

printJobSchema.index({ status: 1, isTestPrint: 1, yearMonth: 1 });

module.exports = mongoose.model('PrintJob', printJobSchema);
