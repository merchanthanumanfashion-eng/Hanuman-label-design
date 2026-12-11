const mongoose = require('mongoose');

const productStyleSchema = new mongoose.Schema({
  styleId: { type: String, required: true, index: true, trim: true },
  styleCode: { type: String, required: true, index: true, trim: true },
  styleName: { type: String, required: true, trim: true },
  brand: { type: String, required: true, index: true, trim: true },
  brandRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Brand', index: true },
  articleType: { type: String, default: 'Unclassified', index: true, trim: true },
  category: { type: String, default: 'Unclassified', index: true, trim: true },
  subcategory: { type: String, default: '', trim: true },
  description: { type: String, default: '' },
  primaryImage: { type: String, default: '' },
  images: [{ type: String }],
  colourImages: { type: mongoose.Schema.Types.Mixed, default: {} },
  status: { type: String, enum: ['Active', 'Inactive', 'On Hold', 'Needs Review'], default: 'Active' },
  sourceFolder: { type: String, default: '' },
  sourceFiles: [{ type: String }],
  sourceType: { type: String, enum: ['excel', 'lsdx', 'hybrid', 'manual'], default: 'excel' },
  verificationStatus: { type: String, enum: ['verified', 'needs_review'], default: 'verified', index: true },
  verificationNotes: [{ type: String }],
  colours: [{ type: String }],
  sizes: [{ type: String }],
  mrpMin: { type: Number, default: 0 },
  mrpMax: { type: Number, default: 0 },
  skuCount: { type: Number, default: 0 },
  labelTemplateCount: { type: Number, default: 0 },
  cataloguedDate: { type: String, default: '' }
}, { timestamps: true });

productStyleSchema.index({ brand: 1, styleCode: 1 }, { unique: true });
productStyleSchema.index({ styleName: 'text', styleCode: 'text', styleId: 'text', brand: 'text', articleType: 'text', category: 'text' });

module.exports = mongoose.model('ProductStyle', productStyleSchema);
