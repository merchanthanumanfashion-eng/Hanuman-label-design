const bwipjs = require('bwip-js');

function validateBarcodeValue(value, type = 'CODE128') {
  const val = String(value || '').trim();
  if (!val) {
    return { valid: false, error: 'Barcode value cannot be empty' };
  }

  const upperType = String(type || 'CODE128').toUpperCase();
  if (upperType === 'EAN13') {
    if (!/^\d{12,13}$/.test(val)) {
      return { valid: false, error: 'EAN-13 requires 12 or 13 numeric digits' };
    }
    return { valid: true, type: 'EAN13', value: val };
  }
  if (upperType === 'EAN8') {
    if (!/^\d{7,8}$/.test(val)) {
      return { valid: false, error: 'EAN-8 requires 7 or 8 numeric digits' };
    }
    return { valid: true, type: 'EAN8', value: val };
  }
  if (upperType === 'CODE128') {
    if (!/^[\x20-\x7E]+$/.test(val)) {
      return { valid: false, error: 'Code 128 supports printable ASCII characters only' };
    }
    return { valid: true, type: 'CODE128', value: val };
  }
  return { valid: false, error: `Unsupported barcode type: ${type}` };
}

async function generateBarcodePng(value, type = 'CODE128', options = {}) {
  const check = validateBarcodeValue(value, type);
  if (!check.valid) {
    throw new Error(check.error);
  }

  const bcid = check.type === 'EAN13' ? 'ean13' : check.type === 'EAN8' ? 'ean8' : 'code128';
  return bwipjs.toBuffer({
    bcid,
    text: check.value,
    scale: options.scale || 3,
    height: options.height || 12,
    includetext: options.includeText !== false,
    textxalign: 'center',
    textsize: 9
  });
}

module.exports = { validateBarcodeValue, generateBarcodePng };
