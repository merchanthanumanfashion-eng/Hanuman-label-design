const mongoose = require('mongoose');

const printerConfigSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  model: { type: String, required: true, trim: true },
  position: { type: String, default: 'TVSE ILP 5210 (TSPL)', trim: true },
  outputFormat: { type: String, default: 'Printer Commands', trim: true },
  connectionType: {
    type: String,
    enum: ['browser_pdf', 'tspl_usb_bridge', 'network_raw'],
    default: 'tspl_usb_bridge'
  },
  host: { type: String, default: '' },
  port: { type: Number, default: 9100 },
  resolutionDpi: { type: Number, default: 203 },
  widthMm: { type: Number, default: 70 },
  heightMm: { type: Number, default: 50 },
  darkness: { type: Number, default: 20, min: 0, max: 20 },
  speed: { type: Number, default: 15, min: 1, max: 15 },
  orientation: { type: String, enum: ['portrait', 'landscape'], default: 'landscape' },
  gapMm: { type: Number, default: 3 },
  offsetXMm: { type: Number, default: 0 },
  offsetYMm: { type: Number, default: 0 },
  defaultCopies: { type: Number, default: 1 },
  isDefault: { type: Boolean, default: false },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

module.exports = mongoose.model('PrinterConfig', printerConfigSchema);
