const { XMLParser } = require('fast-xml-parser');
const { APPROVED_LABEL_ELEMENTS } = require('./labelPrintService');

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_'
});

function decodeBase64(b64) {
  if (!b64 || typeof b64 !== 'string') return '';
  try {
    return Buffer.from(b64, 'base64').toString('utf8').replace(/\0/g, '').trim();
  } catch {
    return '';
  }
}

function parseLsdxXml(xmlString, filePath = '') {
  const result = {
    valid: false,
    error: null,
    printerModel: 'TSC TSPL-N (203 dpi)',
    printerDev: '',
    printerResolution: 203,
    paperWidthMm: 72,
    paperHeightMm: 50,
    labelWidthMm: 70,
    labelHeightMm: 50,
    orientation: 'landscape',
    rows: 1,
    cols: 1,
    rowGapMm: 3,
    colGapMm: 0,
    variables: {},
    drawObjects: [],
    extractedFields: {
      brand: '',
      articleNo: '',
      productType: '',
      size: '',
      colour: '',
      mrp: null,
      skuCode: '',
      barcodeValue: '',
      countryOfOrigin: '',
      netQty: ''
    },
    elements: [],
    compatibilityMode: 'reconstructed'
  };

  try {
    const parsed = parser.parse(xmlString);
    const doc = parsed?.labelshopdocument;
    if (!doc) {
      result.error = 'Missing <labelshopdocument> root element';
      result.compatibilityMode = 'metadata_only';
      return result;
    }

    const lf = doc.labelform || {};
    const paperOuter = lf.paper || {};
    const paperInner = paperOuter.paper || {};
    const printer = paperOuter.printer || {};
    const labellayer = lf.labellayer || {};
    const labelformat = labellayer.labelformat || {};
    const labelNode = labelformat.label || {};

    // Dimensions in LSDX are in 0.01 mm units (e.g., 7000 = 70 mm)
    const pw = Number(paperInner['@_width']) || 7200;
    const ph = Number(paperInner['@_height']) || 5000;
    const lw = Number(labelNode['@_width']) || pw;
    const lh = Number(labelNode['@_height']) || ph;

    result.paperWidthMm = Math.round((pw / 100) * 10) / 10;
    result.paperHeightMm = Math.round((ph / 100) * 10) / 10;
    result.labelWidthMm = Math.round((lw / 100) * 10) / 10;
    result.labelHeightMm = Math.round((lh / 100) * 10) / 10;
    result.orientation = Number(paperInner['@_orientation']) === 2 || result.labelHeightMm > result.labelWidthMm
      ? 'portrait'
      : 'landscape';

    result.printerModel = printer['@_name'] || 'TSC TSPL-N (203 dpi)';
    result.printerDev = printer['@_dev'] || result.printerModel;
    result.printerResolution = Number(printer['@_dpix']) || 203;
    result.rows = Number(labelNode['@_rows']) || 1;
    result.cols = Number(labelNode['@_cols']) || 1;
    result.rowGapMm = Math.round(((Number(labelNode['@_rowgap']) || 300) / 100) * 10) / 10;
    result.colGapMm = Math.round(((Number(labelNode['@_colgap']) || 0) / 100) * 10) / 10;

    // Parse variables
    const rawVars = lf.variables?.variable;
    const varList = Array.isArray(rawVars) ? rawVars : rawVars ? [rawVars] : [];
    const varMap = {};
    for (const v of varList) {
      const id = String(v['@_id'] || '');
      if (id) {
        varMap[id] = decodeBase64(v['@_data']);
      }
    }
    result.variables = varMap;

    // Parse objvarlink ("objId,varId:objId,varId...")
    const objToVar = {};
    const linkStr = labellayer.objvarlink?.['@_link'] || '';
    for (const pair of linkStr.split(':')) {
      const [objId, varId] = pair.split(',');
      if (objId && varId) {
        objToVar[String(objId).trim()] = String(varId).trim();
      }
    }

    // Parse drawobj elements
    const rawObjs = labellayer.labelobjects?.drawobj;
    const objList = Array.isArray(rawObjs) ? rawObjs : rawObjs ? [rawObjs] : [];

    for (const obj of objList) {
      const id = String(obj['@_id'] || '');
      const type = String(obj['@_type'] || '');
      const varId = objToVar[id];
      const value = varId ? (varMap[varId] || '') : '';

      const leftMm = Math.round(((Number(obj['@_left']) || 0) / 100) * 10) / 10;
      const topMm = Math.round(((Number(obj['@_top']) || 0) / 100) * 10) / 10;
      const rightMm = Math.round(((Number(obj['@_right']) || 0) / 100) * 10) / 10;
      const bottomMm = Math.round(((Number(obj['@_bottom']) || 0) / 100) * 10) / 10;
      const widthMm = Math.max(4, Math.round((rightMm - leftMm) * 10) / 10);
      const heightMm = Math.max(3, Math.round((bottomMm - topMm) * 10) / 10);

      result.drawObjects.push({
        id,
        type,
        value,
        leftMm,
        topMm,
        widthMm,
        heightMm,
        rotation: obj['@_rotation'] || '0',
        font: obj.font?.['@_facename'] || 'Arial',
        fontHeight: Number(obj.font?.['@_height']) || 600
      });

      if (type === 'drawbarcode' && value) {
        result.extractedFields.barcodeValue = value;
        result.extractedFields.skuCode = result.extractedFields.skuCode || value;
      }
    }

    // Heuristic extraction of product fields from decoded variables
    const allVarValues = Object.values(varMap).map(s => s.trim()).filter(Boolean);

    // Known patterns in TVSE LSDX files
    for (const val of allVarValues) {
      if (!result.extractedFields.skuCode && /^[A-Z]{4,}[0-9]{5,}$/i.test(val)) {
        result.extractedFields.skuCode = val.toUpperCase();
        if (!result.extractedFields.barcodeValue) {
          result.extractedFields.barcodeValue = val.toUpperCase();
        }
      }
      if (!result.extractedFields.mrp && /^[0-9]{3,5}(\.00)?$/.test(val)) {
        const num = Number(val);
        if (num >= 199 && num <= 25000) {
          result.extractedFields.mrp = num;
        }
      }
      if (!result.extractedFields.countryOfOrigin && val.toUpperCase() === 'INDIA') {
        result.extractedFields.countryOfOrigin = 'INDIA';
      }
      if (!result.extractedFields.netQty && /^0?\d+\s*U$/i.test(val)) {
        result.extractedFields.netQty = val.toUpperCase();
      }
      if (!result.extractedFields.productType && /^(TROUSER|TROUSERS|SHIRT|SHIRTS|SHORT|SHORTS|CARGO|JOGGER|JOGGERS|CARGO TROUSERS|CARGO SHORTS)$/i.test(val)) {
        result.extractedFields.productType = val.toUpperCase();
      }
    }

    // Also infer from filename & path
    const baseName = filePath.split('/').pop().replace(/\.lsdx$/i, '');
    const parts = baseName.split('-').filter(Boolean);
    if (parts.length >= 2) {
      const lastPart = parts[parts.length - 1].toUpperCase();
      if (/^(26|28|30|32|34|36|38|40|42|44|XS|S|M|L|XL|XXL|2XL|3XL|FREE)$/i.test(lastPart)) {
        result.extractedFields.size = result.extractedFields.size || lastPart;
      }
    }

    // Find articleNo (e.g. CRC-LEN-SORT-BLK) inside variables
    const baseWithoutSize = result.extractedFields.size && baseName.toUpperCase().endsWith('-' + result.extractedFields.size)
      ? baseName.slice(0, -(result.extractedFields.size.length + 1))
      : baseName;

    for (const val of allVarValues) {
      if (val.toUpperCase() === baseWithoutSize.toUpperCase() || /^[A-Z0-9/]+-[A-Z0-9/]+-[A-Z0-9\s/]+$/i.test(val)) {
        if (!val.includes('@') && !val.includes('Road') && !val.includes('Village') && val.length <= 35) {
          result.extractedFields.articleNo = result.extractedFields.articleNo || val;
        }
      }
    }

    // Reconstruct using approved B&W 70x50mm horizontal garment label layout
    result.labelWidthMm = 70;
    result.labelHeightMm = 50;
    result.orientation = 'landscape';
    result.elements = APPROVED_LABEL_ELEMENTS.map((el) => ({ ...el }));

    result.valid = true;
    return result;
  } catch (err) {
    result.error = err.message;
    result.compatibilityMode = 'metadata_only';
    return result;
  }
}

module.exports = { parseLsdxXml };
