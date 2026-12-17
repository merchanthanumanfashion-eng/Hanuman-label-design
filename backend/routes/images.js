const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const sharp = require('sharp');

const ProductImage = require('../models/ProductImage');
const ProductStyle = require('../models/ProductStyle');
const ListingSyncItem = require('../models/ListingSyncItem');
const ImageSyncLog = require('../models/ImageSyncLog');
const { authenticate, authorizeRoles, recordAudit } = require('../middleware/auth');
const {
  ensureConfigured,
  verifyCloudinaryConnection,
  computeFileHash,
  validateImageUpload,
  uploadImageBuffer,
  deleteCloudinaryImage
} = require('../services/cloudinaryService');
const {
  parseMyntraListingWorkbook,
  isMyntraConfigured,
  syncSingleListingItem
} = require('../services/myntraImageSyncService');

const router = express.Router();
router.use(authenticate, authorizeRoles('admin'));
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

// GET /api/images
router.get('/', authenticate, async (req, res) => {
  try {
    const { brand, styleCode, colour, verificationStatus, page = 1, limit = 36 } = req.query;
    const filter = {};
    if (brand) filter.brand = brand;
    if (styleCode) filter.styleCode = { $regex: styleCode, $options: 'i' };
    if (colour) filter.colour = colour.toUpperCase();
    if (verificationStatus) filter.verificationStatus = verificationStatus;

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 36));

    const [images, total] = await Promise.all([
      ProductImage.find(filter).sort({ brand: 1, styleCode: 1, colour: 1 }).skip((pageNum - 1) * limitNum).limit(limitNum).lean(),
      ProductImage.countDocuments(filter)
    ]);

    res.json({
      images,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/images/cloudinary/status (Admin only - never exposes API secret)
router.get('/cloudinary/status', authenticate, authorizeRoles('admin'), async (req, res) => {
  try {
    const status = await verifyCloudinaryConnection();
    res.json({ connected: status.ok, cloudName: status.cloudName, status: status.status });
  } catch (err) {
    res.status(500).json({ connected: false, error: err.message });
  }
});

// POST /api/images/upload (Admin only)
router.post('/upload', authenticate, authorizeRoles('admin'), upload.single('image'), async (req, res) => {
  try {
    const check = validateImageUpload(req.file);
    if (!check.valid) return res.status(400).json({ error: check.error });

    const brand = String(req.body.brand || '').trim().toUpperCase();
    const styleId = String(req.body.styleId || '').trim().toUpperCase();
    const styleCode = String(req.body.styleCode || '').trim().toUpperCase();
    const colour = String(req.body.colour || '').trim().toUpperCase();

    const fileHash = computeFileHash(req.file.buffer);
    const dupFilter = { fileHash };
    if (brand) dupFilter.brand = brand;
    if (styleId) dupFilter.styleId = styleId;
    else if (styleCode) dupFilter.styleCode = styleCode;

    const existing = await ProductImage.findOne(dupFilter).lean();
    if (existing) {
      return res.status(409).json({
        error: 'Duplicate image detected for this style',
        duplicate: true,
        existingImage: existing
      });
    }

    let docPayload;
    if (ensureConfigured()) {
      const uploaded = await uploadImageBuffer(req.file.buffer, {
        brand,
        styleId,
        styleCode,
        originalFilename: req.file.originalname
      });
      docPayload = {
        filename: path.basename(uploaded.cloudinaryPublicId),
        originalFilename: req.file.originalname,
        storedPath: '',
        thumbnailPath: '',
        urlPath: uploaded.cloudinaryUrl,
        thumbnailUrl: uploaded.thumbnailUrl,
        cloudinaryUrl: uploaded.cloudinaryUrl,
        cloudinaryPublicId: uploaded.cloudinaryPublicId,
        cloudinaryFolder: uploaded.cloudinaryFolder,
        fileHash,
        mimeType: req.file.mimetype,
        width: uploaded.width,
        height: uploaded.height,
        sizeBytes: uploaded.sizeBytes,
        brand,
        styleId,
        styleCode,
        colour,
        imageSource: 'cloudinary_upload',
        verificationStatus: (styleId || styleCode) ? 'verified' : 'needs_review'
      };
    } else {
      const imgDir = path.resolve(__dirname, '../uploads/images');
      const thumbDir = path.resolve(__dirname, '../uploads/thumbnails');
      if (!fs.existsSync(imgDir)) fs.mkdirSync(imgDir, { recursive: true });
      if (!fs.existsSync(thumbDir)) fs.mkdirSync(thumbDir, { recursive: true });

      const hash = crypto.randomBytes(4).toString('hex');
      const safeName = `${hash}_${req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const storedPath = path.join(imgDir, safeName);
      const thumbPath = path.join(thumbDir, safeName);

      fs.writeFileSync(storedPath, req.file.buffer);
      const meta = await sharp(req.file.buffer).metadata();
      await sharp(req.file.buffer).resize(480, 600, { fit: 'cover' }).jpeg({ quality: 85 }).toFile(thumbPath);

      docPayload = {
        filename: safeName,
        originalFilename: req.file.originalname,
        storedPath,
        thumbnailPath: thumbPath,
        urlPath: `/uploads/images/${safeName}`,
        thumbnailUrl: `/uploads/thumbnails/${safeName}`,
        fileHash,
        mimeType: req.file.mimetype,
        width: meta.width || 0,
        height: meta.height || 0,
        sizeBytes: req.file.size,
        brand,
        styleId,
        styleCode,
        colour,
        imageSource: 'manual_upload',
        verificationStatus: (styleId || styleCode) ? 'verified' : 'needs_review'
      };
    }

    const doc = await ProductImage.create(docPayload);

    if (brand && (styleId || styleCode)) {
      const styleQuery = styleId ? { brand, styleId } : { brand, styleCode };
      await ProductStyle.updateMany(styleQuery, {
        $addToSet: { images: doc.urlPath },
        $set: { primaryImage: doc.urlPath }
      });
    }

    await recordAudit(req, 'UPLOAD_IMAGE', 'ProductImage', doc._id, {
      filename: doc.filename,
      brand,
      styleId,
      styleCode,
      cloudinaryPublicId: doc.cloudinaryPublicId || ''
    });
    res.status(201).json({ image: doc });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/images/upload-multiple (Admin only - supports multiple images per Style ID)
router.post('/upload-multiple', authenticate, authorizeRoles('admin'), upload.array('images', 10), async (req, res) => {
  try {
    const files = req.files || [];
    if (files.length === 0) return res.status(400).json({ error: 'At least one image file is required' });

    const brand = String(req.body.brand || '').trim().toUpperCase();
    const styleId = String(req.body.styleId || '').trim().toUpperCase();
    const styleCode = String(req.body.styleCode || '').trim().toUpperCase();
    const colour = String(req.body.colour || '').trim().toUpperCase();

    const uploadedDocs = [];
    const duplicates = [];
    const errors = [];

    for (const file of files) {
      const check = validateImageUpload(file);
      if (!check.valid) {
        errors.push({ filename: file.originalname, error: check.error });
        continue;
      }
      const fileHash = computeFileHash(file.buffer);
      const dupFilter = { fileHash };
      if (brand) dupFilter.brand = brand;
      if (styleId) dupFilter.styleId = styleId;
      else if (styleCode) dupFilter.styleCode = styleCode;

      const existing = await ProductImage.findOne(dupFilter).lean();
      if (existing) {
        duplicates.push({ filename: file.originalname, existingId: existing._id });
        continue;
      }

      try {
        const up = await uploadImageBuffer(file.buffer, {
          brand,
          styleId,
          styleCode,
          originalFilename: file.originalname
        });
        const doc = await ProductImage.create({
          filename: path.basename(up.cloudinaryPublicId),
          originalFilename: file.originalname,
          urlPath: up.cloudinaryUrl,
          thumbnailUrl: up.thumbnailUrl,
          cloudinaryUrl: up.cloudinaryUrl,
          cloudinaryPublicId: up.cloudinaryPublicId,
          cloudinaryFolder: up.cloudinaryFolder,
          fileHash,
          mimeType: file.mimetype,
          width: up.width,
          height: up.height,
          sizeBytes: up.sizeBytes,
          brand,
          styleId,
          styleCode,
          colour,
          imageSource: 'cloudinary_upload',
          verificationStatus: (styleId || styleCode) ? 'verified' : 'needs_review'
        });
        uploadedDocs.push(doc);

        if (brand && (styleId || styleCode)) {
          const styleQuery = styleId ? { brand, styleId } : { brand, styleCode };
          await ProductStyle.updateMany(styleQuery, {
            $addToSet: { images: doc.urlPath }
          });
        }
      } catch (e) {
        errors.push({ filename: file.originalname, error: e.message });
      }
    }

    res.status(201).json({ uploaded: uploadedDocs, duplicates, errors });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/images/:id/replace (Admin only)
router.put('/:id/replace', authenticate, authorizeRoles('admin'), upload.single('image'), async (req, res) => {
  try {
    const check = validateImageUpload(req.file);
    if (!check.valid) return res.status(400).json({ error: check.error });

    const existing = await ProductImage.findById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Image record not found' });

    const fileHash = computeFileHash(req.file.buffer);
    const oldUrl = existing.urlPath;

    const uploaded = await uploadImageBuffer(req.file.buffer, {
      brand: existing.brand,
      styleId: existing.styleId,
      styleCode: existing.styleCode,
      originalFilename: req.file.originalname,
      publicId: existing.cloudinaryPublicId || null,
      overwrite: Boolean(existing.cloudinaryPublicId)
    });

    existing.filename = path.basename(uploaded.cloudinaryPublicId);
    existing.originalFilename = req.file.originalname;
    existing.urlPath = uploaded.cloudinaryUrl;
    existing.thumbnailUrl = uploaded.thumbnailUrl;
    existing.cloudinaryUrl = uploaded.cloudinaryUrl;
    existing.cloudinaryPublicId = uploaded.cloudinaryPublicId;
    existing.cloudinaryFolder = uploaded.cloudinaryFolder;
    existing.fileHash = fileHash;
    existing.mimeType = req.file.mimetype;
    existing.width = uploaded.width;
    existing.height = uploaded.height;
    existing.sizeBytes = uploaded.sizeBytes;
    existing.imageSource = 'cloudinary_replace';
    await existing.save();

    if (oldUrl && oldUrl !== existing.urlPath) {
      await ProductStyle.updateMany({ images: oldUrl }, { $set: { 'images.$': existing.urlPath } });
      await ProductStyle.updateMany({ primaryImage: oldUrl }, { $set: { primaryImage: existing.urlPath } });
    }

    await recordAudit(req, 'REPLACE_IMAGE', 'ProductImage', existing._id, {
      cloudinaryPublicId: existing.cloudinaryPublicId
    });
    res.json({ image: existing });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/images/:id (Admin only)
router.delete('/:id', authenticate, authorizeRoles('admin'), async (req, res) => {
  try {
    const existing = await ProductImage.findById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Image record not found' });

    if (existing.cloudinaryPublicId) {
      await deleteCloudinaryImage(existing.cloudinaryPublicId);
    }
    if (existing.storedPath && fs.existsSync(existing.storedPath)) {
      try { fs.unlinkSync(existing.storedPath); } catch { }
    }
    if (existing.thumbnailPath && fs.existsSync(existing.thumbnailPath)) {
      try { fs.unlinkSync(existing.thumbnailPath); } catch { }
    }

    if (existing.urlPath) {
      await ProductStyle.updateMany({ images: existing.urlPath }, { $pull: { images: existing.urlPath } });
      await ProductStyle.updateMany({ primaryImage: existing.urlPath }, { $set: { primaryImage: '' } });
    }

    await ProductImage.deleteOne({ _id: existing._id });
    await recordAudit(req, 'DELETE_IMAGE', 'ProductImage', existing._id, {
      cloudinaryPublicId: existing.cloudinaryPublicId || ''
    });
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/images/sync/dashboard
router.get('/sync/dashboard', authenticate, async (req, res) => {
  try {
    const { styleId, brand, articleNumber, colour, syncStatus, page = 1, limit = 50 } = req.query;
    const filter = {};
    if (styleId) filter.styleId = { $regex: styleId.trim(), $options: 'i' };
    if (brand) filter.brand = brand.trim().toUpperCase();
    if (articleNumber) filter.articleNumber = { $regex: articleNumber.trim(), $options: 'i' };
    if (colour) filter.colour = { $regex: colour.trim(), $options: 'i' };
    if (syncStatus) filter.syncStatus = syncStatus;

    const skip = (Math.max(1, Number(page)) - 1) * Math.min(200, Number(limit));
    const pageLimit = Math.min(200, Number(limit));

    const [
      items,
      filteredTotal,
      totalProducts,
      imagesSynced,
      imagesPending,
      failedSync,
      missingStyleIds,
      brands,
      colours,
      unmatchedRecords
    ] = await Promise.all([
      ListingSyncItem.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(pageLimit).lean(),
      ListingSyncItem.countDocuments(filter),
      ListingSyncItem.countDocuments({}),
      ListingSyncItem.countDocuments({ syncStatus: 'synced' }),
      ListingSyncItem.countDocuments({ syncStatus: 'pending' }),
      ListingSyncItem.countDocuments({ syncStatus: 'failed' }),
      ListingSyncItem.countDocuments({ syncStatus: 'missing_style_id' }),
      ListingSyncItem.distinct('brand'),
      ListingSyncItem.distinct('colour'),
      ListingSyncItem.find({
        $or: [
          { syncStatus: 'missing_style_id' },
          { unmatchedReason: { $ne: '' } }
        ]
      }).sort({ updatedAt: -1 }).limit(100).lean()
    ]);

    res.json({
      stats: {
        totalProducts,
        imagesSynced,
        imagesPending,
        failedSync,
        missingStyleIds
      },
      myntraConfigured: isMyntraConfigured(),
      cloudinaryConfigured: ensureConfigured(),
      filters: {
        brands: brands.filter(Boolean).sort(),
        colours: colours.filter(Boolean).sort()
      },
      items,
      unmatchedRecords,
      pagination: {
        total: filteredTotal,
        page: Number(page),
        limit: pageLimit
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/images/sync/upload-sheet (Admin only)
router.post('/sync/upload-sheet', authenticate, authorizeRoles('admin'), upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please upload an Excel listing sheet (.xlsx or .xls).' });
    }
    const ext = path.extname(req.file.originalname || '').toLowerCase();
    if (!['.xlsx', '.xls'].includes(ext)) {
      return res.status(400).json({ error: 'Invalid file type. Only .xlsx and .xls Excel files are supported.' });
    }

    const parsed = parseMyntraListingWorkbook(req.file.buffer);
    if (parsed.items.length === 0) {
      return res.status(400).json({
        error: 'No valid product rows found in the uploaded Excel sheet after removing null/empty data.'
      });
    }

    const ops = parsed.items.map((item) => ({
      updateOne: {
        filter: { dedupeKey: item.dedupeKey },
        update: {
          $set: {
            styleId: item.styleId,
            sellerSku: item.sellerSku,
            brand: item.brand,
            articleNumber: item.articleNumber,
            colour: item.colour,
            articleType: item.articleType,
            styleName: item.styleName,
            sheetName: item.sheetName,
            sourceRowCount: item.sourceRowCount,
            unmatchedReason: item.unmatchedReason
          },
          $setOnInsert: {
            syncStatus: item.syncStatus,
            imageCount: 0,
            cloudinaryUrls: []
          }
        },
        upsert: true
      }
    }));

    await ListingSyncItem.bulkWrite(ops, { ordered: false });

    const missingStyleIdsCount = parsed.items.filter((i) => !i.styleId).length;
    await recordAudit(req, 'UPLOAD_MYNTRA_LISTING_SHEET', 'ListingSyncItem', null, {
      filename: req.file.originalname,
      parsedCount: parsed.items.length,
      totalRowsRead: parsed.totalRowsRead,
      skippedNullRows: parsed.skippedNullRows,
      missingStyleIdsCount
    });

    res.json({
      success: true,
      filename: req.file.originalname,
      sheetCount: parsed.sheetCount,
      totalRowsRead: parsed.totalRowsRead,
      skippedNullRows: parsed.skippedNullRows,
      parsedCount: parsed.items.length,
      missingStyleIdsCount
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/images/sync/run (Admin only)
router.post('/sync/run', authenticate, authorizeRoles('admin'), async (req, res) => {
  try {
    const { mode = 'all', itemIds = [] } = req.body || {};
    let query = {};
    if (mode === 'selected') {
      if (!Array.isArray(itemIds) || itemIds.length === 0) {
        return res.status(400).json({ error: 'Select at least one product to sync.' });
      }
      query = { _id: { $in: itemIds } };
    } else if (mode === 'missing') {
      query = { syncStatus: { $in: ['pending', 'failed'] }, styleId: { $ne: '' } };
    } else if (mode === 'refresh') {
      query = { styleId: { $ne: '' } };
    } else {
      query = { syncStatus: { $in: ['pending', 'failed'] }, styleId: { $ne: '' } };
    }

    const targets = await ListingSyncItem.find(query).limit(250);
    if (targets.length === 0) {
      return res.status(400).json({ error: 'No matching products found for this sync operation.' });
    }

    const job = await ImageSyncLog.create({
      jobCode: `SYNC-${Date.now()}`,
      mode,
      status: 'running',
      totalProducts: targets.length,
      startedAt: new Date(),
      createdBy: req.user?.email || req.user?.name || 'admin'
    });

    let syncedCount = 0;
    let failedCount = 0;
    let missingCount = 0;
    const unmatchedRecords = [];
    const details = [];
    let fatalError = '';

    for (const item of targets) {
      if (!item.styleId) {
        missingCount += 1;
        unmatchedRecords.push({
          styleId: '',
          brand: item.brand,
          articleNumber: item.articleNumber,
          sellerSku: item.sellerSku,
          colour: item.colour,
          reason: 'Missing Style ID'
        });
        details.push({
          styleId: '',
          brand: item.brand,
          articleNumber: item.articleNumber,
          colour: item.colour,
          status: 'missing_style_id',
          imageCount: 0,
          error: 'Missing Style ID'
        });
        continue;
      }

      try {
        const result = await syncSingleListingItem(item, { forceRefresh: mode === 'refresh' });
        syncedCount += 1;
        details.push({
          styleId: item.styleId,
          brand: item.brand,
          articleNumber: item.articleNumber,
          colour: item.colour,
          status: 'synced',
          imageCount: result.imageCount,
          error: ''
        });
      } catch (err) {
        failedCount += 1;
        item.syncStatus = 'failed';
        item.lastError = err.message;
        if (err.code === 'MAPPING_MISMATCH' || err.code === 'NO_IMAGES') {
          item.unmatchedReason = err.message;
          unmatchedRecords.push({
            styleId: item.styleId,
            brand: item.brand,
            articleNumber: item.articleNumber,
            sellerSku: item.sellerSku,
            colour: item.colour,
            reason: err.message
          });
        }
        await item.save();

        details.push({
          styleId: item.styleId,
          brand: item.brand,
          articleNumber: item.articleNumber,
          colour: item.colour,
          status: 'failed',
          imageCount: 0,
          error: err.message
        });

        if (err.code === 'MYNTRA_NOT_CONFIGURED') {
          fatalError = err.message;
          break;
        }
      }
    }

    job.imagesSynced = syncedCount;
    job.failedSync = failedCount;
    job.missingStyleIds = missingCount;
    job.imagesPending = Math.max(0, targets.length - syncedCount - failedCount - missingCount);
    job.unmatchedRecords = unmatchedRecords;
    job.details = details;
    job.completedAt = new Date();
    job.status = fatalError ? 'failed' : failedCount > 0 ? (syncedCount > 0 ? 'partial' : 'failed') : 'completed';
    await job.save();

    await recordAudit(req, 'RUN_MYNTRA_IMAGE_SYNC', 'ImageSyncLog', job._id, {
      jobCode: job.jobCode,
      mode,
      syncedCount,
      failedCount,
      missingCount
    });

    if (fatalError) {
      return res.status(400).json({ error: fatalError, job });
    }

    res.json({ job });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/images/sync/history
router.get('/sync/history', authenticate, async (req, res) => {
  try {
    const logs = await ImageSyncLog.find({}).sort({ createdAt: -1 }).limit(30).lean();
    res.json({ logs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
