const crypto = require('crypto');
const cloudinary = require('cloudinary').v2;

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif'
]);

const MAX_FILE_BYTES = 20 * 1024 * 1024; // 20 MB

function ensureConfigured() {
  const cloudName = String(process.env.CLOUDINARY_CLOUD_NAME || '').trim().replace(/^["']|["']$/g, '');
  const apiKey = String(process.env.CLOUDINARY_API_KEY || '').trim().replace(/^["']|["']$/g, '');
  const apiSecret = String(process.env.CLOUDINARY_API_SECRET || '').trim().replace(/^["']|["']$/g, '');
  if (!cloudName || !apiKey || !apiSecret) {
    return false;
  }
  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true
  });
  return true;
}

function sanitizeSegment(val, fallback = 'UNASSIGNED') {
  const cleaned = String(val || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

function buildFolderPath({ company = 'hanuman-fashion', brand = '', styleId = '', styleCode = '' }) {
  const companySeg = String(company || 'hanuman-fashion').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-');
  const brandSeg = sanitizeSegment(brand, 'GENERAL');
  const styleSeg = sanitizeSegment(styleId || styleCode, 'UNASSIGNED_STYLE');
  return `${companySeg}/${brandSeg}/${styleSeg}`;
}

function computeFileHash(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function validateImageUpload(file) {
  if (!file || !file.buffer) {
    return { valid: false, error: 'Image file is required' };
  }
  const mime = String(file.mimetype || '').toLowerCase();
  if (!ALLOWED_MIME_TYPES.has(mime)) {
    return { valid: false, error: `Unsupported image type (${mime || 'unknown'}). Allowed: JPEG, PNG, WEBP, GIF.` };
  }
  if (file.size > MAX_FILE_BYTES) {
    return { valid: false, error: 'Image file exceeds maximum allowed size of 20 MB' };
  }
  return { valid: true };
}

async function verifyCloudinaryConnection() {
  if (!ensureConfigured()) {
    throw new Error('Cloudinary environment variables are missing');
  }
  const res = await cloudinary.api.ping();
  return { ok: res?.status === 'ok', status: res?.status || 'unknown', cloudName: process.env.CLOUDINARY_CLOUD_NAME };
}

function buildThumbnailUrl(publicId) {
  ensureConfigured();
  return cloudinary.url(publicId, {
    width: 480,
    height: 600,
    crop: 'fill',
    quality: 'auto',
    fetch_format: 'auto',
    secure: true
  });
}

async function uploadImageBuffer(buffer, { brand = '', styleId = '', styleCode = '', originalFilename = 'image.jpg', publicId = null, overwrite = false } = {}) {
  if (!ensureConfigured()) {
    throw new Error('Cloudinary environment variables are not configured');
  }

  const folder = buildFolderPath({ company: 'hanuman-fashion', brand, styleId, styleCode });
  const baseName = String(originalFilename || 'image')
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 48) || 'image';

  const uploadOpts = publicId
    ? { public_id: publicId, overwrite: true, invalidate: true, resource_type: 'image' }
    : {
        folder,
        public_id: `${baseName}_${crypto.randomBytes(4).toString('hex')}`,
        overwrite,
        resource_type: 'image'
      };

  const result = await new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(uploadOpts, (err, res) => {
      if (err) return reject(err);
      resolve(res);
    });
    stream.end(buffer);
  });

  return {
    cloudinaryUrl: result.secure_url,
    cloudinaryPublicId: result.public_id,
    cloudinaryFolder: folder,
    thumbnailUrl: buildThumbnailUrl(result.public_id),
    width: result.width || 0,
    height: result.height || 0,
    sizeBytes: result.bytes || buffer.length,
    format: result.format || ''
  };
}

async function deleteCloudinaryImage(publicId) {
  if (!publicId || !ensureConfigured()) return { result: 'skipped' };
  return cloudinary.uploader.destroy(publicId, { resource_type: 'image', invalidate: true });
}

module.exports = {
  ensureConfigured,
  verifyCloudinaryConnection,
  buildFolderPath,
  computeFileHash,
  validateImageUpload,
  uploadImageBuffer,
  deleteCloudinaryImage,
  buildThumbnailUrl
};
