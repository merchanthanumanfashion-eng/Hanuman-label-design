const mongoose = require('mongoose');

const printAgentSchema = new mongoose.Schema(
  {
    agentId: { type: String, required: true, unique: true, index: true },
    name: { type: String, default: 'TVSE ILP 5210 (TSPL)' },
    printerIp: { type: String, default: '' },
    printerPort: { type: Number, default: 9100 },
    lastSeen: { type: Date, default: Date.now, index: true }
  },
  {
    collection: 'printAgents',
    versionKey: false
  }
);

module.exports = mongoose.model('PrintAgent', printAgentSchema);
