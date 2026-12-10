const fs = require('fs');
const path = require('path');
const ProductImage = require('../models/ProductImage');
const ProductStyle = require('../models/ProductStyle');
const env = require('../config/env');

async function listImages(req, res, next) {
  try {
    const { brand, verificationStatus, styleId, page = 1, limit = 36 } = req.query;
    const filter = {};
    if (brand) filter.brandName = brand.toUpperCase();
    if (verificationStatus) filter.verificationStatus = verificationStatus;
    if (styleId) filter.styleId = new RegExp(styleId, 'i');

    const pageNum = Math.max(1, parseInt(page, 10));
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10)));

    const [total, items, missingStylesCount] = await Promise.all([
      ProductImage.countDocuments(filter),
      ProductImage.find(filter).sort({ createdAt: -1 }).skip((pageNum - 1) * limitNum).limit(limitNum).lean(),
      ProductStyle.countDocuments({ ...(brand ? { brandName: brand.toUpperCase() } : {}), hasImages: false }),
    ]);

    res.json({
      items,
      missingStylesCount,
      pagination: { total, page: pageNum, limit: limitNum, totalPages: Math.ceil(total / limitNum) },
    });
  } catch (err) {
    next(err);
  }
}

async function uploadImage(req, res, next) {
  try {
    if (!req.file) return res.status(400).json({ error: 'Image file is required' });
    const { brandName, styleId, colour } = req.body;

    const imgDir = path.join(env.uploadDir, 'images');
    const thumbDir = path.join(env.uploadDir, 'thumbnails');
    [imgDir, thumbDir].forEach((d) => {
      if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
    });

    const filename = `${Date.now()}_${req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const finalPath = path.join(imgDir, filename);
    const thumbPath = path.join(thumbDir, filename);
    fs.renameSync(req.file.path, finalPath);
    fs.copyFileSync(finalPath, thumbPath);

    let styleDoc = null;
    if (styleId) {
      styleDoc = await ProductStyle.findOne({
        ...(brandName ? { brandName: brandName.toUpperCase() } : {}),
        styleId,
      });
    }

    const img = await ProductImage.create({
      imageUrl: `/uploads/images/${filename}`,
      thumbnailUrl: `/uploads/thumbnails/${filename}`,
      storagePath: finalPath,
      originalFilename: req.file.originalname,
      brandName: (brandName || styleDoc?.brandName || '').toUpperCase(),
      styleRef: styleDoc?._id || null,
      styleId: styleDoc?.styleId || styleId || '',
      colour: colour || '',
      imageSource: 'manual_upload',
      fileSize: req.file.size,
      verificationStatus: styleDoc ? 'Verified' : 'Needs Review',
      uploadedBy: req.user?.email || 'admin',
    });

    if (styleDoc && !styleDoc.primaryImage) {
      styleDoc.primaryImage = img._id;
      styleDoc.primaryImageUrl = img.thumbnailUrl;
      styleDoc.hasImages = true;
      await styleDoc.save();
    }

    res.status(201).json({ image: img });
  } catch (err) {
    next(err);
  }
}

async function updateImage(req, res, next) {
  try {
    const { verificationStatus, styleId, colour, isPrimary } = req.body;
    const img = await ProductImage.findById(req.params.id);
    if (!img) return res.status(404).json({ error: 'Image not found' });

    if (verificationStatus) img.verificationStatus = verificationStatus;
    if (colour !== undefined) img.colour = colour;
    if (styleId) {
      img.styleId = styleId;
      const st = await ProductStyle.findOne({ styleId, ...(img.brandName ? { brandName: img.brandName } : {}) });
      if (st) {
        img.styleRef = st._id;
        st.hasImages = true;
        if (isPrimary || !st.primaryImage) {
          st.primaryImage = img._id;
          st.primaryImageUrl = img.thumbnailUrl || img.imageUrl;
          img.isPrimary = true;
        }
        await st.save();
      }
    }
    await img.save();
    res.json({ image: img });
  } catch (err) {
    next(err);
  }
}

module.exports = { listImages, uploadImage, updateImage };
