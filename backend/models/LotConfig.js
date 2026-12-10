const mongoose = require('mongoose');

const lotConfigSchema = new mongoose.Schema({
  key: { type: String, default: 'default', unique: true },
  lNumbers: { type: [String], default: ['L-111', 'L-112', 'L-113'] },
  recentLots: { type: [String], default: [] },
  lastCode13: { type: String, default: '1234567890123' },
  lastLotNumber: { type: String, default: '' }
}, { timestamps: true });

module.exports = mongoose.model('LotConfig', lotConfigSchema);
