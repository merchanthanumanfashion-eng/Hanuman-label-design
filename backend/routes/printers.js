const express = require('express');
const PrinterConfig = require('../models/PrinterConfig');
const { authenticate, authorizeRoles, recordAudit } = require('../middleware/auth');
const { listSystemPrinters } = require('../services/windowsPrinterService');

const router = express.Router();

router.get('/', authenticate, async (req, res) => {
  const printers = await PrinterConfig.find({}).sort({ isDefault: -1, name: 1 });
  res.json({ printers });
});

router.get('/system', authenticate, async (req, res) => {
  const systemPrinters = await listSystemPrinters();
  res.json({ systemPrinters });
});

router.post('/', authenticate, authorizeRoles('admin'), async (req, res) => {
  try {
    if (req.body.isDefault) {
      await PrinterConfig.updateMany({}, { $set: { isDefault: false } });
    }
    const created = await PrinterConfig.create(req.body);
    await recordAudit(req, 'CREATE_PRINTER', 'PrinterConfig', created._id, { name: created.name });
    res.status(201).json({ printer: created });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.patch('/:id', authenticate, authorizeRoles('admin', 'operator', 'user'), async (req, res) => {
  try {
    const isAdmin = req.user.role === 'admin';
    const patch = isAdmin
      ? req.body
      : {
          ...(req.body.darkness !== undefined ? { darkness: req.body.darkness } : {}),
          ...(req.body.speed !== undefined ? { speed: req.body.speed } : {}),
          ...(req.body.resolutionDpi !== undefined ? { resolutionDpi: req.body.resolutionDpi } : {})
        };
    if (isAdmin && patch.isDefault) {
      await PrinterConfig.updateMany({}, { $set: { isDefault: false } });
    }
    const updated = await PrinterConfig.findByIdAndUpdate(req.params.id, { $set: patch }, { new: true });
    if (!updated) return res.status(404).json({ error: 'Printer not found' });
    await recordAudit(req, 'UPDATE_PRINTER', 'PrinterConfig', updated._id, patch);
    res.json({ printer: updated });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
