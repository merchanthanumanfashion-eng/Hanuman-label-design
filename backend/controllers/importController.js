const fs = require('fs');
const path = require('path');
const ImportJob = require('../models/ImportJob');
const { runZipImport } = require('../services/importEngine');
const env = require('../config/env');

async function listImportJobs(req, res, next) {
  try {
    const jobs = await ImportJob.find().sort({ createdAt: -1 }).limit(30).lean();
    res.json({ jobs });
  } catch (err) {
    next(err);
  }
}

async function getImportJob(req, res, next) {
  try {
    const job = await ImportJob.findById(req.params.id).lean();
    if (!job) return res.status(404).json({ error: 'Import job not found' });
    res.json({ job });
  } catch (err) {
    next(err);
  }
}

async function uploadAndImport(req, res, next) {
  try {
    if (!req.file) return res.status(400).json({ error: 'File is required (ZIP)' });
    const io = req.app.get('io');
    const buf = fs.readFileSync(req.file.path);
    const job = await runZipImport({
      zipBuffer: buf,
      sourceName: req.file.originalname,
      triggeredBy: req.user?.email || 'admin',
      io,
    });
    fs.unlink(req.file.path, () => {});
    res.status(201).json({ job });
  } catch (err) {
    next(err);
  }
}

async function reimportWorkspaceTvse(req, res, next) {
  try {
    if (!fs.existsSync(env.tvseZipPath)) {
      return res.status(404).json({ error: `TVSE FILES.zip not found at ${env.tvseZipPath}` });
    }
    const io = req.app.get('io');
    const buf = fs.readFileSync(env.tvseZipPath);
    const job = await runZipImport({
      zipBuffer: buf,
      sourceName: path.basename(env.tvseZipPath),
      triggeredBy: req.user?.email || 'admin',
      io,
    });
    res.status(201).json({ job });
  } catch (err) {
    next(err);
  }
}

async function downloadIssueReport(req, res, next) {
  try {
    const job = await ImportJob.findById(req.params.id).lean();
    if (!job) return res.status(404).json({ error: 'Import job not found' });

    const header = 'Severity,Category,Brand,Style ID,SKU Code,Source File,Message\n';
    const rows = (job.issues || []).map((i) =>
      [i.severity, i.category, i.brandName, i.styleId, i.skuCode, i.sourceFile, i.message]
        .map((v) => `"${String(v || '').replace(/"/g, '""')}"`)
        .join(',')
    );
    const csv = header + rows.join('\n');
    res.setHeader('Content-Disposition', `attachment; filename="import_report_${job._id}.csv"`);
    res.setHeader('Content-Type', 'text/csv');
    res.send(csv);
  } catch (err) {
    next(err);
  }
}

module.exports = { listImportJobs, getImportJob, uploadAndImport, reimportWorkspaceTvse, downloadIssueReport };
