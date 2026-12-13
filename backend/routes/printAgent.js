const express = require('express');
const AgentPrintJob = require('../models/AgentPrintJob');
const PrintAgent = require('../models/PrintAgent');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

// GET /api/print-agent/status
router.get('/status', authenticate, async (req, res) => {
  try {
    const agent = await PrintAgent.findOne({}).sort({ lastSeen: -1 }).lean();
    const now = Date.now();
    const lastSeenMs = agent?.lastSeen ? new Date(agent.lastSeen).getTime() : 0;
    const online = Boolean(lastSeenMs && now - lastSeenMs <= 60000);
    res.json({
      online,
      lastSeen: agent?.lastSeen || null,
      agent: agent || null
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/print-agent/jobs (last 50 jobs)
router.get('/jobs', authenticate, async (req, res) => {
  try {
    const jobs = await AgentPrintJob.find({})
      .select('-tspl')
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json({ jobs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/print-agent/jobs/:id
router.get('/jobs/:id', authenticate, async (req, res) => {
  try {
    const job = await AgentPrintJob.findById(req.params.id).select('-tspl').lean();
    if (!job) return res.status(404).json({ error: 'Print job not found' });
    res.json({ job });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/print-agent/jobs/:id/reprint
router.post('/jobs/:id/reprint', authenticate, async (req, res) => {
  try {
    const source = await AgentPrintJob.findById(req.params.id).lean();
    if (!source) return res.status(404).json({ error: 'Print job not found' });

    const created = await AgentPrintJob.create({
      tspl: source.tspl,
      copies: source.copies || 1,
      labelName: source.labelName || 'Label',
      status: 'pending',
      errorMessage: '',
      createdAt: new Date(),
      printedAt: null,
      createdBy: req.user?.username || 'system'
    });

    res.status(201).json({
      job: {
        _id: created._id,
        copies: created.copies,
        labelName: created.labelName,
        status: created.status,
        errorMessage: created.errorMessage,
        createdAt: created.createdAt,
        printedAt: created.printedAt,
        createdBy: created.createdBy
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
