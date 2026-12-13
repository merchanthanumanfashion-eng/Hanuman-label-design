require('dotenv').config({ path: require('path').resolve(__dirname, '.env') });
const net = require('net');

const PRINTER_IP = process.env.PRINTER_IP || '192.168.1.50';
const PRINTER_PORT = Number(process.env.PRINTER_PORT) || 9100;

const now = new Date().toLocaleString();
const tspl = [
  'SIZE 70 mm, 50 mm',
  'GAP 3 mm, 0 mm',
  'DIRECTION 1',
  'CLS',
  'TEXT 40,40,"3",0,1,1,"HANUMAN FASHION - TEST OK"',
  `TEXT 40,100,"2",0,1,1,"${now}"`,
  `TEXT 40,150,"2",0,1,1,"Printer: ${PRINTER_IP}:${PRINTER_PORT}"`,
  'PRINT 1,1',
  ''
].join('\r\n');

console.log(`Sending test label to ${PRINTER_IP}:${PRINTER_PORT}...`);

const client = net.createConnection({ host: PRINTER_IP, port: PRINTER_PORT }, () => {
  client.write(Buffer.from(tspl, 'latin1'), (err) => {
    if (err) {
      console.error('Write failed:', err.message);
      client.destroy();
      process.exit(1);
    }
    client.end();
  });
});

client.setTimeout(8000, () => {
  console.error(`Timeout: could not reach printer at ${PRINTER_IP}:${PRINTER_PORT}`);
  client.destroy();
  process.exit(1);
});

client.on('close', (hadError) => {
  if (!hadError) {
    console.log('TEST OK: Test label sent successfully!');
    process.exit(0);
  }
});

client.on('error', (err) => {
  console.error(`Connection error (${PRINTER_IP}:${PRINTER_PORT}): ${err.message}`);
  client.destroy();
  process.exit(1);
});
