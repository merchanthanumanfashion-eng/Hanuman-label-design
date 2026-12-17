const mongoose = require('mongoose');

const authLockSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  lockedUntil: { type: Date, default: null },
  owner: { type: String, default: '' }
});

module.exports = mongoose.model('AuthLock', authLockSchema);
