const mongoose = require('mongoose');
const path = require('path');
const fs = require('fs');

let memoryServer = null;

function maskUri(uri) {
  return uri.replace(/(mongodb(?:\+srv)?:\/\/[^:]+:)[^@]+(@)/, '$1***$2');
}

function getDbNameFromUri(uri) {
  const withoutQuery = uri.split('?')[0];
  const match = withoutQuery.match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^/]+)$/);
  return match ? match[1] : null;
}

async function connectDB() {
  const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/hanuman_fashion';
  const useFallback = process.env.USE_MEMORY_DB_FALLBACK !== 'false';
  const isSrv = uri.startsWith('mongodb+srv://');

  try {
    if (uri.includes('<db_password>')) {
      throw new Error('MONGODB_URI still contains the <db_password> placeholder in backend/.env');
    }

    const connectOptions = {
      serverSelectionTimeoutMS: isSrv ? 10000 : 2500
    };
    if (!getDbNameFromUri(uri)) {
      connectOptions.dbName = 'hanuman_fashion';
    }

    await mongoose.connect(uri, connectOptions);
    console.log(`[DB] Connected to MongoDB: ${maskUri(uri)} (db: ${mongoose.connection.name})`);
    return { mode: 'mongodb', uri };
  } catch (err) {
    if (!useFallback) {
      throw err;
    }
    console.warn(`[DB] MongoDB unavailable (${err.message}). Starting embedded MongoMemoryServer...`);
    const { MongoMemoryServer } = require('mongodb-memory-server');
    const dbPath = path.resolve(__dirname, '../.mongodb_data');
    if (!fs.existsSync(dbPath)) fs.mkdirSync(dbPath, { recursive: true });

    try {
      memoryServer = await MongoMemoryServer.create({
        instance: {
          dbName: 'hanuman_fashion',
          dbPath,
          storageEngine: 'wiredTiger'
        }
      });
    } catch {
      memoryServer = await MongoMemoryServer.create({
        instance: { dbName: 'hanuman_fashion' }
      });
    }

    const memUri = memoryServer.getUri();
    await mongoose.connect(memUri);
    console.log(`[DB] Connected to embedded MongoMemoryServer: ${memUri}`);
    return { mode: 'memory', uri: memUri };
  }
}

async function disconnectDB() {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
  }
}

module.exports = { connectDB, disconnectDB };
