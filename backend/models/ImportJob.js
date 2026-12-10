const mongoose = require('mongoose');

const importJobSchema = new mongoose.Schema({
  jobId: { type: String, required: true, unique: true },
  filename: { type: String, required: true },
  sourceType: { type: String, enum: ['zip', 'xlsx', 'lsdx', 'image', 'mixed'], default: 'zip' },
  status: { type: String, enum: ['queued', 'processing', 'completed', 'failed'], default: 'queued' },
  progressPercent: { type: Number, default: 0 },
  currentPhase: { type: String, default: 'Initializing' },
  triggeredBy: { type: String, default: 'system' },
  startedAt: { type: Date, default: Date.now },
  completedAt: { type: Date },
  summary: {
    totalFilesProcessed: { type: Number, default: 0 },
    successfulImports: { type: Number, default: 0 },
    failedImports: { type: Number, default: 0 },
    totalBrands: { type: Number, default: 0 },
    totalStyles: { type: Number, default: 0 },
    totalSkus: { type: Number, default: 0 },
    totalColours: { type: Number, default: 0 },
    totalSizes: { type: Number, default: 0 },
    totalImages: { type: Number, default: 0 },
    totalLsdxTemplates: { type: Number, default: 0 },
    duplicateRecords: { type: Number, default: 0 },
    unmatchedLabels: { type: Number, default: 0 },
    missingImages: { type: Number, default: 0 },
    needsReviewCount: { type: Number, default: 0 },
    urlShortcutsPreserved: { type: Number, default: 0 },
    pendingMyntraSync: { type: Number, default: 0 },
    totalRowsRead: { type: Number, default: 0 }
  },
  isActiveMaster: { type: Boolean, default: false },
  errors: [{
    file: String,
    reason: String,
    severity: { type: String, enum: ['error', 'warning', 'info'], default: 'warning' },
    details: String
  }],
  reportPath: { type: String, default: '' }
}, { timestamps: true });

module.exports = mongoose.model('ImportJob', importJobSchema);
