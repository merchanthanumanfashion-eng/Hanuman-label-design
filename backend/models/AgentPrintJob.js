const mongoose = require('mongoose');

const agentPrintJobSchema = new mongoose.Schema(
  {
    tspl: { type: String, required: true },
    copies: { type: Number, default: 1, min: 1 },
    labelName: { type: String, default: 'Label' },
    status: {
      type: String,
      enum: ['pending', 'printing', 'printed', 'failed'],
      default: 'pending',
      index: true
    },
    errorMessage: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now, index: true },
    printedAt: { type: Date, default: null },
    createdBy: { type: String, default: 'system' }
  },
  {
    collection: 'printJobs',
    versionKey: false
  }
);

agentPrintJobSchema.index({ status: 1, createdAt: 1 });
agentPrintJobSchema.index({ createdAt: -1 });

module.exports = mongoose.model('AgentPrintJob', agentPrintJobSchema);
