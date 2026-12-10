const mongoose = require('mongoose');
const path = require('path');
const fs = require('fs');

let memoryServer = null;

async function connectDB() {
  const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/hanuman_fashion';
  const useFallback = process.env.USE_MEMORY_DB_FALLBACK !== 'false';

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 2500
    });
    console.log(`[DB] Connected to MongoDB: ${uri}`);
    return { mode: 'mongodb', uri };
  } catch (err) {
    if (!useFallback) {
      throw err;
    }
    console.warn(`[DB] Local MongoDB unavailable (${err.message}). Starting embedded MongoMemoryServer...`);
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
