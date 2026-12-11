require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const path = require('path');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const BATCH_SIZE = 500;
const INDEX_OPTION_KEYS = [
  'name',
  'unique',
  'sparse',
  'expireAfterSeconds',
  'partialFilterExpression',
  'weights',
  'default_language',
  'language_override',
  'collation'
];

function buildIndexOptions(idx) {
  const opts = {};
  for (const key of INDEX_OPTION_KEYS) {
    if (idx[key] !== undefined) {
      opts[key] = idx[key];
    }
  }
  return opts;
}

async function copyCollection(srcDb, dstDb, name) {
  const srcCol = srcDb.collection(name);
  const dstCol = dstDb.collection(name);

  const docs = await srcCol.find({}).toArray();
  await dstCol.drop().catch(() => {});

  if (docs.length > 0) {
    for (let i = 0; i < docs.length; i += BATCH_SIZE) {
      const batch = docs.slice(i, i + BATCH_SIZE);
      await dstCol.insertMany(batch, { ordered: true });
    }
  } else {
    await dstDb.createCollection(name).catch(() => {});
  }

  const indexes = await srcCol.indexes();
  for (const idx of indexes) {
    if (idx.name === '_id_') continue;
    await dstCol.createIndex(idx.key, buildIndexOptions(idx));
  }

  const srcCount = await srcCol.countDocuments({});
  const dstCount = await dstCol.countDocuments({});
  return { name, srcCount, dstCount };
}

async function main() {
  const atlasUri = process.env.MONGODB_URI;
  if (!atlasUri || atlasUri.includes('<db_password>')) {
    throw new Error('Valid MONGODB_URI is required in backend/.env');
  }

  const dbPath = path.resolve(__dirname, '../.mongodb_data');
  let memoryServer = null;
  let srcConn = null;
  let dstConn = null;

  try {
    console.log('[Migrate] Starting fallback MongoMemoryServer (read-only usage)...');
    memoryServer = await MongoMemoryServer.create({
      instance: {
        dbName: 'hanuman_fashion',
        dbPath,
        storageEngine: 'wiredTiger'
      }
    });

    const memUri = memoryServer.getUri();
    srcConn = await mongoose.createConnection(memUri).asPromise();
    const dbsInfo = await srcConn.db.admin().listDatabases();
    const candidateDbs = dbsInfo.databases
      .map((d) => d.name)
      .filter((n) => !['admin', 'config', 'local'].includes(n));
    const sourceDbName = candidateDbs.includes('hanuman_fashion')
      ? 'hanuman_fashion'
      : (candidateDbs[0] || 'test');
    const srcDb = srcConn.client.db(sourceDbName);
    console.log(`[Migrate] Connected to fallback DB (${sourceDbName}).`);

    dstConn = await mongoose.createConnection(atlasUri, {
      dbName: 'hanuman_fashion',
      serverSelectionTimeoutMS: 10000
    }).asPromise();
    console.log('[Migrate] Connected to Atlas DB (hanuman_fashion).');

    const collections = await srcDb.listCollections().toArray();
    const userCollections = collections
      .map((c) => c.name)
      .filter((name) => !name.startsWith('system.'))
      .sort();

    const results = [];
    for (const name of userCollections) {
      const res = await copyCollection(srcDb, dstConn.db, name);
      results.push(res);
      console.log(`[Migrate] ${res.name}: fallback=${res.srcCount}, atlas=${res.dstCount}`);
    }

    console.log('\n=== Migration Verification Table ===');
    console.log('| collection name | count in fallback | count in Atlas |');
    console.log('| --- | ---: | ---: |');
    let allMatch = true;
    for (const r of results) {
      if (r.srcCount !== r.dstCount) allMatch = false;
      console.log(`| ${r.name} | ${r.srcCount} | ${r.dstCount} |`);
    }

    if (!allMatch) {
      throw new Error('Count mismatch detected between fallback and Atlas!');
    }
    console.log('\n[Migrate] All collection counts match!');
  } finally {
    if (dstConn) await dstConn.close().catch(() => {});
    if (srcConn) await srcConn.close().catch(() => {});
    if (memoryServer) await memoryServer.stop().catch(() => {});
  }
}

main().catch((err) => {
  console.error('[Migrate] Failed:', err);
  process.exit(1);
});
