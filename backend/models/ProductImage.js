const mongoose = require('mongoose');

const productImageSchema = new mongoose.Schema({
  filename: { type: String, required: true, trim: true },
  originalFilename: { type: String, required: true, trim: true },
  storedPath: { type: String, default: '' },
  thumbnailPath: { type: String, default: '' },
  urlPath: { type: String, required: true },
  thumbnailUrl: { type: String, default: '' },
  cloudinaryUrl: { type: String, default: '' },
  cloudinaryPublicId: { type: String, index: true, default: '' },
  cloudinaryFolder: { type: String, default: '' },
  fileHash: { type: String, index: true, default: '' },
  isPrimary: { type: Boolean, default: false },
  mimeType: { type: String, default: 'image/jpeg' },
  width: { type: Number, default: 0 },
  height: { type: Number, default: 0 },
  sizeBytes: { type: Number, default: 0 },
  brand: { type: String, index: true, default: '' },
  styleId: { type: String, index: true, default: '' },
  styleCode: { type: String, index: true, default: '' },
  colour: { type: String, index: true, default: '' },
  skuAssociation: { type: String, default: '' },
  imageSource: { type: String, default: '' },
  verificationStatus: { type: String, enum: ['verified', 'needs_review', 'unmatched'], default: 'verified' }
}, { timestamps: true });

productImageSchema.index({ brand: 1, styleCode: 1, colour: 1 });
productImageSchema.index({ brand: 1, styleId: 1, fileHash: 1 });

module.exports = mongoose.model('ProductImage', productImageSchema);
