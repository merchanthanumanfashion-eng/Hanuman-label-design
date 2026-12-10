const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

module.exports = {
  port: parseInt(process.env.PORT, 10) || 5000,
  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/hanuman_fashion',
  useMemoryDbFallback: process.env.USE_MEMORY_DB_FALLBACK !== 'false',
  jwtSecret: process.env.JWT_SECRET || 'hanuman_threadstock_secret_dev_key',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  uploadDir: path.resolve(__dirname, '..', process.env.UPLOAD_DIR || './uploads'),
  logDir: path.resolve(__dirname, '..', process.env.LOG_DIR || './logs'),
  tvseZipPath: path.resolve(__dirname, '..', process.env.TVSE_ZIP_PATH || '../TVSE FILES.zip'),
};
