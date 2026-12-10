const fs = require('fs');
const path = require('path');

const logDir = path.resolve(__dirname, '../logs');
if (!fs.existsSync(logDir)) {
  fs.mkdirSync(logDir, { recursive: true });
}

const logFile = path.join(logDir, 'app.log');

function format(level, message, meta) {
  const ts = new Date().toISOString();
  const extra = meta ? ` ${meta instanceof Error ? meta.stack || meta.message : JSON.stringify(meta)}` : '';
  return `[${ts}] [${level}] ${message}${extra}`;
}

function write(level, message, meta) {
  const line = format(level, message, meta);
  if (level === 'ERROR') console.error(line);
  else if (level === 'WARN') console.warn(line);
  else console.log(line);
  try {
    fs.appendFileSync(logFile, line + '\n');
  } catch (_) {}
}

module.exports = {
  info: (msg, meta) => write('INFO', msg, meta),
  warn: (msg, meta) => write('WARN', msg, meta),
  error: (msg, meta) => write('ERROR', msg, meta),
};
