const mongoose = require('mongoose');

const skuSchema = new mongoose.Schema({
  styleRef: { type: mongoose.Schema.Types.ObjectId, ref: 'ProductStyle', index: true },
  styleId: { type: String, index: true, trim: true },
  styleCode: { type: String, required: true, index: true, trim: true },
  brand: { type: String, required: true, index: true, trim: true },
  sellerSkuCode: { type: String, index: true, trim: true, default: '' },
  skuId: { type: String, index: true, trim: true, default: '' },
  skuCode: { type: String, required: true, index: true, trim: true },
  van: { type: String, trim: true, default: '' },
  colour: { type: String, index: true, trim: true, default: 'UNSPECIFIED' },
  size: { type: String, index: true, trim: true, default: 'FREE' },
  mrp: { type: Number, default: 0 },
  barcodeValue: { type: String, index: true, trim: true, default: '' },
  barcodeType: { type: String, enum: ['CODE128', 'EAN13', 'EAN8'], default: 'CODE128' },
  imageUrl: { type: String, default: '' },
  status: { type: String, enum: ['Active', 'Inactive', 'Needs Review'], default: 'Active' },
  sourceFile: { type: String, default: '' },
  sourceType: { type: String, enum: ['excel', 'lsdx', 'hybrid', 'manual'], default: 'excel' },
  verificationStatus: { type: String, enum: ['verified', 'needs_review'], default: 'verified' },
  verificationNotes: [{ type: String }],
  isDuplicate: { type: Boolean, default: false },
  duplicateOf: { type: String, default: '' },
  hasLabelTemplate: { type: Boolean, default: false }
}, { timestamps: true });

skuSchema.index({ brand: 1, skuCode: 1, sellerSkuCode: 1 });
skuSchema.index({ skuCode: 'text', sellerSkuCode: 'text', skuId: 'text', van: 'text', styleCode: 'text', brand: 'text', colour: 'text' });

module.exports = mongoose.model('Sku', skuSchema);
