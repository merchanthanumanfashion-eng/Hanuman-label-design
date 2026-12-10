require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const fs = require('fs');
const path = require('path');
const { connectDB, disconnectDB } = require('../config/db');
const { seedDefaults } = require('../config/seed');
const { runZipImport } = require('../services/importEngine');

async function main() {
  await connectDB();
  await seedDefaults();

  const zipPath = path.resolve(__dirname, '../../TVSE FILES.zip');
  if (!fs.existsSync(zipPath)) {
    console.error('TVSE FILES.zip not found at:', zipPath);
    process.exit(1);
  }

  console.log('Starting recursive import of TVSE FILES.zip...');
  const buf = fs.readFileSync(zipPath);
  const job = await runZipImport(buf, 'TVSE FILES.zip', {
    triggeredBy: 'cli-script',
    clearExisting: true
  });

  console.log('Import completed! Job ID:', job.jobId);
  console.log('Summary:', JSON.stringify(job.summary, null, 2));
  await disconnectDB();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
