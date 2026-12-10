const multer = require('multer');
const path = require('path');
const fs = require('fs');
const env = require('../config/env');

const tempDir = path.join(env.uploadDir, 'tmp');
if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, tempDir),
  filename: (_req, file, cb) => cb(null, `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`),
});

const upload = multer({
  storage,
  limits: { fileSize: 250 * 1024 * 1024 },
});

module.exports = upload;
