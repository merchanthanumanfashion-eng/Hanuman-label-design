const mongoose = require('mongoose');

const ListingSyncItemSchema = new mongoose.Schema(
  {
    dedupeKey: { type: String, required: true, unique: true, index: true },
    styleId: { type: String, default: '', index: true },
    sellerSku: { type: String, default: '', index: true },
    brand: { type: String, default: '', index: true },
    articleNumber: { type: String, default: '', index: true },
    colour: { type: String, default: '', index: true },
    articleType: { type: String, default: '' },
    styleName: { type: String, default: '' },
    sheetName: { type: String, default: '' },
    sheet: { type: String, default: '' },
    allSheets: [{ type: String, index: true }],
    syncStatus: {
      type: String,
      enum: ['pending', 'synced', 'failed', 'missing_style_id'],
      default: 'pending',
      index: true,
    },
    imageCount: { type: Number, default: 0 },
    cloudinaryUrls: [{ type: String }],
    lastError: { type: String, default: '' },
    unmatchedReason: { type: String, default: '' },
    lastSyncedAt: { type: Date },
    sourceRowCount: { type: Number, default: 1 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('ListingSyncItem', ListingSyncItemSchema);
