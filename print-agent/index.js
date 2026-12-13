require('dotenv').config({ path: require('path').resolve(__dirname, '.env') });
const fs = require('fs');
const path = require('path');
const net = require('net');
const { MongoClient } = require('mongodb');

const MONGODB_URI = process.env.MONGODB_URI;
const PRINTER_IP = process.env.PRINTER_IP || '192.168.1.50';
const PRINTER_PORT = Number(process.env.PRINTER_PORT) || 9100;
const POLL_INTERVAL_MS = Math.max(500, Number(process.env.POLL_INTERVAL_MS) || 2000);
const HEARTBEAT_INTERVAL_MS = Math.max(5000, Number(process.env.HEARTBEAT_INTERVAL_MS) || 30000);
const AGENT_ID = process.env.AGENT_ID || 'office-tvse-5210';
const AGENT_NAME = process.env.AGENT_NAME || 'TVSE ILP 5210 (TSPL)';
const LOG_DIR = path.resolve(__dirname, 'logs');
const LOG_RETENTION_DAYS = 7;

if (!MONGODB_URI) {
  console.error('Missing MONGODB_URI in print-agent/.env');
  process.exit(1);
}

function ensureLogDir() {
  if (!fs.existsSync(LOG_DIR)) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
  }
}

function cleanupOldLogs() {
  try {
    ensureLogDir();
    const cutoff = Date.now() - LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000;
    for (const file of fs.readdirSync(LOG_DIR)) {
      if (!file.endsWith('.log')) continue;
      const fullPath = path.join(LOG_DIR, file);
      const stat = fs.statSync(fullPath);
      if (stat.mtimeMs < cutoff) {
        fs.unlinkSync(fullPath);
      }
    }
  } catch (err) {
    console.error('[LogCleanup] Error:', err.message);
  }
}

function log(level, message) {
  ensureLogDir();
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10);
  const line = `[${now.toISOString()}] [${level}] ${message}`;
  console.log(line);
  try {
    fs.appendFileSync(path.join(LOG_DIR, `agent-${dateStr}.log`), line + '\n', 'utf8');
  } catch {
    // ignore file write errors
  }
}

function sendTsplOverTcp(ip, port, tsplStr) {
  return new Promise((resolve, reject) => {
    const buffer = Buffer.from(String(tsplStr || ''), 'latin1');
    if (buffer.length === 0) {
      return reject(new Error('Empty TSPL payload'));
    }

    let settled = false;
    const client = net.createConnection({ host: ip, port }, () => {
      client.write(buffer, (writeErr) => {
        if (writeErr) {
          if (!settled) {
            settled = true;
            client.destroy();
            reject(new Error(`Printer write error: ${writeErr.message}`));
          }
          return;
        }
        client.end();
      });
    });

    client.setTimeout(8000, () => {
      if (!settled) {
        settled = true;
        client.destroy();
        reject(new Error(`Printer timeout (${ip}:${port}) - check if printer is powered on and connected`));
      }
    });

    client.on('close', (hadError) => {
      if (!settled && !hadError) {
        settled = true;
        resolve();
      }
    });

    client.on('error', (err) => {
      if (!settled) {
        settled = true;
        client.destroy();
        reject(new Error(`Printer connection failed (${ip}:${port}): ${err.message}`));
      }
    });
  });
}

async function connectWithRetry(client) {
  while (true) {
    try {
      await client.connect();
      return;
    } catch (err) {
      log('ERROR', `MongoDB connect failed (${err.message}). Retrying in 5s...`);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}

async function start() {
  cleanupOldLogs();
  const client = new MongoClient(MONGODB_URI, {
    serverSelectionTimeoutMS: 10000,
    retryWrites: true,
    retryReads: true
  });

  await connectWithRetry(client);
  const db = client.db();
  const printJobs = db.collection('printJobs');
  const printAgents = db.collection('printAgents');

  log('INFO', `Print Agent connected to MongoDB Atlas (db: ${db.databaseName}). Target printer: ${PRINTER_IP}:${PRINTER_PORT}`);

  let isPolling = false;
  let stopping = false;

  async function sendHeartbeat() {
    if (stopping) return;
    try {
      await printAgents.updateOne(
        { agentId: AGENT_ID },
        {
          $set: {
            agentId: AGENT_ID,
            name: AGENT_NAME,
            printerIp: PRINTER_IP,
            printerPort: PRINTER_PORT,
            lastSeen: new Date()
          }
        },
        { upsert: true }
      );
    } catch (err) {
      log('ERROR', `Heartbeat failed: ${err.message}`);
    }
  }

  async function pollOnce() {
    if (isPolling || stopping) return;
    isPolling = true;
    try {
      const res = await printJobs.findOneAndUpdate(
        { status: 'pending' },
        { $set: { status: 'printing' } },
        { sort: { createdAt: 1 }, returnDocument: 'after' }
      );
      const job = res?.value !== undefined ? res.value : res;
      if (!job) return;

      log('INFO', `Printing job ${job._id} (${job.labelName || 'Label'}, copies: ${job.copies || 1})`);
      try {
        await sendTsplOverTcp(PRINTER_IP, PRINTER_PORT, job.tspl);
        await printJobs.updateOne(
          { _id: job._id },
          {
            $set: {
              status: 'printed',
              printedAt: new Date(),
              errorMessage: ''
            }
          }
        );
        log('INFO', `Printed job ${job._id} successfully`);
      } catch (printErr) {
        await printJobs.updateOne(
          { _id: job._id },
          {
            $set: {
              status: 'failed',
              errorMessage: printErr.message
            }
          }
        );
        log('ERROR', `Job ${job._id} failed: ${printErr.message}`);
      }
    } catch (err) {
      log('ERROR', `Poll error: ${err.message}`);
    } finally {
      isPolling = false;
    }
  }

  await sendHeartbeat();
  const pollTimer = setInterval(pollOnce, POLL_INTERVAL_MS);
  const heartbeatTimer = setInterval(sendHeartbeat, HEARTBEAT_INTERVAL_MS);
  const logCleanupTimer = setInterval(cleanupOldLogs, 12 * 60 * 60 * 1000);

  async function shutdown() {
    if (stopping) return;
    stopping = true;
    log('INFO', 'Shutting down Print Agent...');
    clearInterval(pollTimer);
    clearInterval(heartbeatTimer);
    clearInterval(logCleanupTimer);
    await client.close().catch(() => {});
    process.exit(0);
  }

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  process.on('unhandledRejection', (err) => {
    log('ERROR', `Unhandled rejection: ${err?.message || err}`);
  });
  process.on('uncaughtException', (err) => {
    log('ERROR', `Uncaught exception: ${err?.message || err}`);
  });
}

start().catch((err) => {
  log('ERROR', `Fatal startup error: ${err.message}`);
  process.exit(1);
});
