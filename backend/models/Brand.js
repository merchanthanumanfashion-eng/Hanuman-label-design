const mongoose = require('mongoose');

const brandSchema = new mongoose.Schema({
  brandId: { type: String, required: true, unique: true, trim: true },
  name: { type: String, required: true, unique: true, trim: true },
  slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
  folderName: { type: String, trim: true },
  logoUrl: { type: String, default: '' },
  description: { type: String, default: '' },
  status: { type: String, enum: ['Active', 'Inactive', 'Needs Review'], default: 'Active' },
  accentColor: { type: String, default: '#2563EB' }
}, { timestamps: true });

brandSchema.index({ name: 'text', brandId: 'text' });

module.exports = mongoose.model('Brand', brandSchema);
