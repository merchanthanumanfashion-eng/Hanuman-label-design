const mongoose = require('mongoose');

const labelElementSchema = new mongoose.Schema({
  id: { type: String, required: true },
  type: { type: String, enum: ['text', 'field', 'barcode', 'logo', 'rect', 'line'], required: true },
  fieldKey: { type: String, default: '' },
  label: { type: String, default: '' },
  text: { type: String, default: '' },
  x: { type: Number, default: 10 },
  y: { type: Number, default: 10 },
  width: { type: Number, default: 120 },
  height: { type: Number, default: 24 },
  rotation: { type: Number, default: 0 },
  fontFamily: { type: String, default: 'Arial' },
  fontSize: { type: Number, default: 10 },
  fontWeight: { type: String, default: 'normal' },
  textAlign: { type: String, default: 'left' },
  color: { type: String, default: '#111111' },
  barcodeType: { type: String, default: 'CODE128' },
  showText: { type: Boolean, default: true },
  caption: { type: String, default: '' },
  underline: { type: Boolean, default: false }
}, { _id: false });

const labelTemplateSchema = new mongoose.Schema({
  templateName: { type: String, required: true, trim: true },
  brand: { type: String, index: true, trim: true, default: 'GLOBAL' },
  category: { type: String, index: true, trim: true, default: 'ALL' },
  styleId: { type: String, index: true, default: '' },
  styleCode: { type: String, index: true, default: '' },
  skuCode: { type: String, index: true, default: '' },
  sellerSkuCode: { type: String, index: true, default: '' },
  originalLsdxPath: { type: String, default: '' },
  lsdxStoredPath: { type: String, default: '' },
  printerModel: { type: String, default: 'TSC TSPL-N (203 dpi)' },
  printerResolution: { type: Number, default: 203 },
  labelWidthMm: { type: Number, default: 70 },
  labelHeightMm: { type: Number, default: 50 },
  paperWidthMm: { type: Number, default: 72 },
  paperHeightMm: { type: Number, default: 50 },
  orientation: { type: String, enum: ['portrait', 'landscape'], default: 'landscape' },
  rows: { type: Number, default: 1 },
  cols: { type: Number, default: 1 },
  rowGapMm: { type: Number, default: 3 },
  colGapMm: { type: Number, default: 0 },
  backgroundColor: { type: String, default: '#FFFFFF' },
  borderWidth: { type: Number, default: 1 },
  borderColor: { type: String, default: '#E5E7EB' },
  isCustom: { type: Boolean, default: false },
  isDefault: { type: Boolean, default: false },
  compatibilityMode: {
    type: String,
    enum: ['reconstructed', 'metadata_only', 'custom_canvas'],
    default: 'reconstructed'
  },
  matchStatus: {
    type: String,
    enum: ['matched', 'unmatched', 'custom'],
    default: 'matched',
    index: true
  },
  extractedFields: { type: mongoose.Schema.Types.Mixed, default: {} },
  rawMetadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  elements: [labelElementSchema]
}, { timestamps: true });

labelTemplateSchema.index({ brand: 1, styleCode: 1 });
labelTemplateSchema.index({ templateName: 'text', brand: 'text', styleCode: 'text', skuCode: 'text', originalLsdxPath: 'text' });

module.exports = mongoose.model('LabelTemplate', labelTemplateSchema);
