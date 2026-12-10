const path = require('path');
const fs = require('fs');
const LabelTemplate = require('../models/LabelTemplate');
const AuditLog = require('../models/AuditLog');
const env = require('../config/env');

async function listTemplates(req, res, next) {
  try {
    const { brand, templateType, styleId, search, page = 1, limit = 30 } = req.query;
    const filter = {};
    if (brand && brand !== 'ALL') filter.brandName = brand.toUpperCase();
    if (templateType) filter.templateType = templateType;
    if (styleId) filter.styleId = new RegExp(styleId, 'i');
    if (search) {
      const rx = new RegExp(search.trim(), 'i');
      filter.$or = [{ templateName: rx }, { skuCode: rx }, { styleId: rx }, { brandName: rx }];
    }

    const pageNum = Math.max(1, parseInt(page, 10));
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10)));

    const [total, items] = await Promise.all([
      LabelTemplate.countDocuments(filter),
      LabelTemplate.find(filter)
        .sort({ isDefault: -1, templateType: 1, updatedAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
        .lean(),
    ]);

    res.json({
      items,
      pagination: { total, page: pageNum, limit: limitNum, totalPages: Math.ceil(total / limitNum) },
    });
  } catch (err) {
    next(err);
  }
}

async function getTemplate(req, res, next) {
  try {
    const template = await LabelTemplate.findById(req.params.id).lean();
    if (!template) return res.status(404).json({ error: 'Label template not found' });
    res.json({ template });
  } catch (err) {
    next(err);
  }
}

async function createTemplate(req, res, next) {
  try {
    const doc = await LabelTemplate.create({
      ...req.body,
      templateType: req.body.templateType || 'custom',
      lsdxSupportLevel: 'full_editor',
      createdBy: req.user?.email || 'admin',
      modifiedBy: req.user?.email || 'admin',
    });

    await AuditLog.create({
      actor: req.user?.email || 'admin',
      actorRole: req.user?.role || 'admin',
      action: 'CREATE_TEMPLATE',
      entityType: 'LabelTemplate',
      entityId: String(doc._id),
      details: { templateName: doc.templateName, brandName: doc.brandName },
    });

    res.status(201).json({ template: doc });
  } catch (err) {
    next(err);
  }
}

async function updateTemplate(req, res, next) {
  try {
    const updates = { ...req.body, modifiedBy: req.user?.email || 'admin' };
    const doc = await LabelTemplate.findByIdAndUpdate(req.params.id, updates, { new: true });
    if (!doc) return res.status(404).json({ error: 'Label template not found' });

    await AuditLog.create({
      actor: req.user?.email || 'admin',
      actorRole: req.user?.role || 'admin',
      action: 'UPDATE_TEMPLATE',
      entityType: 'LabelTemplate',
      entityId: String(doc._id),
    });

    res.json({ template: doc });
  } catch (err) {
    next(err);
  }
}

async function downloadOriginalLsdx(req, res, next) {
  try {
    const doc = await LabelTemplate.findById(req.params.id).lean();
    if (!doc || !doc.storedLsdxFile) {
      return res.status(404).json({ error: 'Original LSDX file not available for this template' });
    }
    const fullPath = path.join(env.uploadDir, 'lsdx', doc.storedLsdxFile);
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'LSDX file missing on disk' });
    }
    res.download(fullPath, `${doc.templateName || 'label'}.lsdx`);
  } catch (err) {
    next(err);
  }
}

module.exports = { listTemplates, getTemplate, createTemplate, updateTemplate, downloadOriginalLsdx };
