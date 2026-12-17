const PDFDocument = require('pdfkit');
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { generateBarcodePng, validateBarcodeValue } = require('./barcodeService');
const { layoutColourValue, applyColourLayoutShift } = require('../../shared/colourLabelFit.mjs');

const MM_TO_PT = 72 / 25.4;
const ARIAL_BOLD_TTF = 'C:/Windows/Fonts/arialbd.ttf';

function computeItemColourFit(item, rawElements, template, printerConfig, options = {}) {
  const elements = Array.isArray(rawElements) ? rawElements : [];
  const colEl = elements.find((el) => el && el.id === 'val-col');
  const rawColourText = colEl
    ? resolveFieldText(colEl.text, item, options)
    : `: ${formatCompleteVan(item)}`;
  return layoutColourValue({
    elements,
    colourText: rawColourText,
    dpi: options.dpi || printerConfig?.resolutionDpi || 203,
    widthMm: template?.labelWidthMm || printerConfig?.widthMm || 70,
    heightMm: template?.labelHeightMm || printerConfig?.heightMm || 50
  });
}

function validateItemsColourFit(items, template, printerConfig, options = {}) {
  const rawElements = (template?.elements && template.elements.length > 0)
    ? template.elements
    : APPROVED_LABEL_ELEMENTS;
  const elements = rawElements.filter((el) => el.type !== 'qrcode');
  const errors = [];
  for (const item of items || []) {
    const fit = computeItemColourFit(item, elements, template, printerConfig, options);
    if (fit.overflow) {
      const skuLabel = item?.skuCode || item?.sellerSkuCode || item?.skuId || 'SKU';
      errors.push(`${skuLabel}: ${fit.error}`);
    }
  }
  return errors;
}

function formatCompleteVan(skuData) {
  const raw = String(skuData?.van || skuData?.sellerSkuCode || '').trim();
  if (!raw) {
    if (skuData?.styleCode && skuData?.colour) return `${skuData.styleCode}-${skuData.colour}`;
    return skuData?.colour || '';
  }
  const size = String(skuData?.size || '').trim();
  if (size && raw.toUpperCase().endsWith(`-${size.toUpperCase()}`)) {
    return raw.slice(0, raw.length - size.length - 1);
  }
  return raw;
}

function getManufacturerByBrand(brand, explicitMfdBy = '') {
  const override = String(explicitMfdBy || '').trim();
  if (override) return override;
  const normalized = String(brand || '').trim().toUpperCase().replace(/\s*&\s*/g, '&').replace(/\s+/g, ' ');
  if (normalized === 'CARBONN CLOTH' || normalized === 'CARBON CLOTH') return 'CR CREATION';
  if (normalized === 'HERE&NOW' || normalized === 'ROUGH&READY') return 'MARUTHI FASHION';
  if (normalized === 'MODA RAPIDO') return 'STAR FASHION';
  return 'HANUMAN FASHION';
}

function resolveFieldText(rawText, skuData, options = {}) {
  let out = String(rawText || '');
  const mrpNum = Number(skuData.mrp);
  const mrpFormatted = mrpNum > 0 ? mrpNum.toFixed(2) : '0.00';
  const completeVan = formatCompleteVan(skuData);
  const mfdName = getManufacturerByBrand(skuData.brand, options.mfdBy || skuData.mfdBy);
  const replacements = {
    '{{brand}}': skuData.brand || '',
    '{{styleCode}}': skuData.styleCode || '',
    '{{styleId}}': skuData.styleId || '',
    '{{styleName}}': skuData.styleName || '',
    '{{articleType}}': skuData.articleType || '',
    '{{colour}}': completeVan,
    '{{size}}': skuData.size || '',
    '{{colourSize}}': `${completeVan} | ${skuData.size || ''}`,
    '{{mrp}}': mrpFormatted,
    '{{skuCode}}': skuData.skuCode || '',
    '{{sellerSkuCode}}': skuData.sellerSkuCode || skuData.skuCode || '',
    '{{skuId}}': skuData.skuId || '',
    '{{van}}': completeVan,
    '{{barcodeValue}}': skuData.barcodeValue || skuData.skuCode || '',
    '{{code13}}': options.code13 ?? skuData.code13 ?? '',
    '{{lotNumber}}': options.lotNumber ?? skuData.lotNumber ?? '',
    '{{lotCode}}': `${options.labelCode || skuData.labelCode || ''}${options.lotNumber ?? skuData.lotNumber ?? ''}`,
    '{{mfdBy}}': mfdName
  };
  for (const [k, v] of Object.entries(replacements)) {
    out = out.split(k).join(v);
  }
  if (/mfd\.?\s*&?\s*pkd\.?\s*by:/i.test(out) && /hanuman fashion/i.test(out)) {
    out = out.replace(/hanuman fashion/gi, mfdName);
  }
  return out;
}

// Approved 70x50mm (350x250px at 5px/mm; 560x400 dots at 203dpi 8 dots/mm) Black & White Garment Label
const APPROVED_LABEL_ELEMENTS = [
  { id: 'lbl-brand', type: 'text', label: 'Brand Label', text: 'Brand Name', x: 14, y: 3, width: 112, height: 15, fontSize: 12.5, fontWeight: 'bold', textAlign: 'left', color: '#000000' },
  { id: 'val-brand', type: 'field', fieldKey: 'brand', label: 'Brand Value', text: ':  {{brand}}', x: 126, y: 3, width: 210, height: 15, fontSize: 12.5, fontWeight: 'bold', textAlign: 'left', color: '#000000' },

  { id: 'lbl-art', type: 'text', label: 'Article Label', text: 'Article No.', x: 14, y: 18, width: 112, height: 12, fontSize: 10.5, fontWeight: 'normal', textAlign: 'left', color: '#000000' },
  { id: 'val-art', type: 'field', fieldKey: 'skuCode', label: 'Article Value', text: ':  {{skuCode}}', x: 126, y: 18, width: 210, height: 12, fontSize: 10.5, fontWeight: 'normal', textAlign: 'left', color: '#000000' },

  { id: 'lbl-prod', type: 'text', label: 'Product Label', text: 'Product', x: 14, y: 30, width: 112, height: 12, fontSize: 10.5, fontWeight: 'normal', textAlign: 'left', color: '#000000' },
  { id: 'val-prod', type: 'field', fieldKey: 'articleType', label: 'Product Value', text: ':  {{articleType}}', x: 126, y: 30, width: 210, height: 12, fontSize: 10.5, fontWeight: 'normal', textAlign: 'left', color: '#000000' },

  { id: 'lbl-size', type: 'text', label: 'Size Label', text: 'Size', x: 14, y: 42, width: 112, height: 15, fontSize: 12.5, fontWeight: 'bold', textAlign: 'left', color: '#000000' },
  { id: 'val-size', type: 'field', fieldKey: 'size', label: 'Size Value', text: ':  {{size}}', x: 126, y: 42, width: 210, height: 15, fontSize: 12.5, fontWeight: 'bold', textAlign: 'left', color: '#000000' },

  { id: 'lbl-col', type: 'text', label: 'Colour Label', text: 'Colour', x: 14, y: 56, width: 112, height: 15, fontSize: 12.5, fontWeight: 'bold', textAlign: 'left', color: '#000000' },
  { id: 'val-col', type: 'field', fieldKey: 'colour', label: 'Colour Value', text: ':  {{colour}}', x: 126, y: 56, width: 210, height: 15, fontSize: 12.5, fontWeight: 'bold', textAlign: 'left', color: '#000000' },

  { id: 'lbl-netqty', type: 'text', label: 'Net Qty Label', text: 'Net Qty', x: 14, y: 70, width: 112, height: 12, fontSize: 10.5, fontWeight: 'normal', textAlign: 'left', color: '#000000' },
  { id: 'val-netqty', type: 'text', label: 'Net Qty Value', text: ':  1 N', x: 126, y: 70, width: 210, height: 12, fontSize: 10.5, fontWeight: 'normal', textAlign: 'left', color: '#000000' },

  { id: 'lbl-orig', type: 'text', label: 'Origin Label', text: 'Country of Origin', x: 14, y: 82, width: 112, height: 12, fontSize: 10.5, fontWeight: 'normal', textAlign: 'left', color: '#000000' },
  { id: 'val-orig', type: 'text', label: 'Origin Value', text: ':  INDIA', x: 126, y: 82, width: 210, height: 12, fontSize: 10.5, fontWeight: 'normal', textAlign: 'left', color: '#000000' },

  { id: 'val-mrp', type: 'field', fieldKey: 'mrp', label: 'MRP Line', text: 'MRP (Incl. of all taxes) : Rs. {{mrp}}', x: 14, y: 94, width: 322, height: 13, fontSize: 10.5, fontWeight: 'normal', textAlign: 'left', color: '#000000' },

  { id: 'el-barcode', type: 'barcode', fieldKey: 'barcodeValue', label: 'Horizontal Code 128 Barcode', text: '{{barcodeValue}}', x: 24, y: 107, width: 302, height: 55, barcodeType: 'CODE128', showText: true, color: '#000000' },

  { id: 'el-divider', type: 'line', label: 'Divider Line', text: '', x: 8, y: 165, width: 334, height: 1, color: '#000000' },

  {
    id: 'el-dmby',
    type: 'text',
    label: 'Mktd. By',
    boldPrefix: 'Mktd. By:',
    text: 'Mktd. By: Building Alyssa, Begonia & Clove, Embassy Tech Village, Outer Ring Rd, Bengaluru - 560103.',
    x: 8,
    y: 168,
    width: 334,
    height: 22,
    fontSize: 8.4,
    fontWeight: 'normal',
    textAlign: 'center',
    color: '#000000'
  },
  {
    id: 'el-mfg',
    type: 'text',
    label: 'Mfd. & Pkd. By',
    boldPrefix: 'Mfd. & Pkd. By:',
    text: 'Mfd. & Pkd. By: HANUMAN FASHION, #41, 1st Main, Prakruthi Layout, Bengaluru Rural, Karnataka - 560073.',
    x: 8,
    y: 192,
    width: 334,
    height: 22,
    fontSize: 8.4,
    fontWeight: 'normal',
    textAlign: 'center',
    color: '#000000'
  },
  {
    id: 'el-complaints',
    type: 'text',
    label: 'Complaints Contact',
    text: 'Complaints: +91 80 61561999 | ccmanager@myntra.com',
    x: 8,
    y: 226,
    width: 224,
    height: 15,
    fontSize: 8.1,
    fontWeight: 'normal',
    textAlign: 'left',
    color: '#000000'
  },
  {
    id: 'el-lot-code',
    type: 'field',
    fieldKey: 'lotCode',
    label: 'Underlined Lot Code',
    text: '{{lotCode}}',
    x: 234,
    y: 226,
    width: 108,
    height: 15,
    fontSize: 8.2,
    fontWeight: 'normal',
    textAlign: 'right',
    underline: true,
    color: '#000000'
  }
];

async function generateLabelsPdf(items, template, printerConfig, outputPath, options = {}) {
  const widthMm = template?.labelWidthMm || printerConfig?.widthMm || 70;
  const heightMm = template?.labelHeightMm || printerConfig?.heightMm || 50;
  const pageWidthPt = widthMm * MM_TO_PT;
  const pageHeightPt = heightMm * MM_TO_PT;
  const rotate180 = Boolean(options.rotate180);
  const copies = Math.max(1, Number(options.copies) || 1);
  const labelCode = String(options.labelCode || '').trim().toUpperCase();

  const dir = path.dirname(outputPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const doc = new PDFDocument({
    size: [pageWidthPt, pageHeightPt],
    margin: 0,
    autoFirstPage: false
  });
  const hasArialBold = fs.existsSync(ARIAL_BOLD_TTF);
  if (hasArialBold) {
    try {
      doc.registerFont('Arial-Bold', ARIAL_BOLD_TTF);
    } catch {
      // fallback to Helvetica-Bold
    }
  }

  const stream = fs.createWriteStream(outputPath);
  doc.pipe(stream);

  const rawElements = (template?.elements && template.elements.length > 0)
    ? template.elements
    : APPROVED_LABEL_ELEMENTS;
  const elements = rawElements.filter((el) => el.type !== 'qrcode');

  // Base layout is 350x250 units; map proportionally to exact physical widthMm x heightMm
  const scaleX = pageWidthPt / 350;
  const scaleY = pageHeightPt / 250;

  for (const item of items) {
    const colourFit = computeItemColourFit(item, elements, template, printerConfig, options);
    if (colourFit.overflow) {
      throw new Error(`${item?.skuCode || 'SKU'}: ${colourFit.error}`);
    }
    const effectiveElements = applyColourLayoutShift(elements, colourFit);

    const qty = Math.max(1, Math.min(500, (Number(item.quantity) || 1) * copies));
    const imgBuffers = {};
    for (const el of effectiveElements) {
      if (el.type === 'barcode') {
        const bcVal = resolveFieldText(el.text || '{{barcodeValue}}', item, options);
        const bcType = el.barcodeType || item.barcodeType || 'CODE128';
        const check = validateBarcodeValue(bcVal, bcType);
        const finalType = check.valid ? check.type : 'CODE128';
        try {
          imgBuffers[el.id] = await generateBarcodePng(bcVal || item.skuCode || '000000', finalType, {
            includeText: el.showText !== false
          });
        } catch {
          imgBuffers[el.id] = await generateBarcodePng(item.skuCode || '000000', 'CODE128', {
            includeText: el.showText !== false
          });
        }
      }
    }

    for (let copy = 0; copy < qty; copy++) {
      doc.addPage({ size: [pageWidthPt, pageHeightPt], margin: 0 });
      doc.save();
      if (rotate180) {
        doc.rotate(180, { origin: [pageWidthPt / 2, pageHeightPt / 2] });
      }

      // Clean white background (no outer label border)
      doc.rect(0, 0, pageWidthPt, pageHeightPt).fill('#FFFFFF');

      for (const el of effectiveElements) {
        const x = (Number(el.x) || 8) * scaleX;
        const y = (Number(el.y) || 8) * scaleY;
        const w = (Number(el.width) || 160) * scaleX;
        const h = (Number(el.height) || 20) * scaleY;

        if (el.type === 'barcode') {
          if (imgBuffers[el.id]) {
            doc.image(imgBuffers[el.id], x, y, { width: w, height: h });
          }
        } else if (el.type === 'rect') {
          // Bottom-right rectangular box with white background & bold black outline
          doc.rect(x, y, w, h).lineWidth(1.1).fillAndStroke('#FFFFFF', el.color || '#000000');
          if (labelCode && (el.id === 'el-empty-box' || el.id === 'ap-empty-box' || (el.label || '').toLowerCase().includes('box'))) {
            doc.font('Helvetica-Bold')
              .fontSize(8)
              .fillColor('#000000')
              .text(labelCode, x, y + (h - 8) / 2 + 0.5, {
                width: w,
                align: 'center',
                lineBreak: false
              });
          }
        } else if (el.type === 'line') {
          doc.moveTo(x, y).lineTo(x + w, y).lineWidth(0.7).stroke(el.color || '#000000');
        } else if (el.id === 'val-col') {
          const basePdfSize = Math.max(3.6, (Number(el.fontSize) || 12.5) * scaleY * 0.92);
          const fitPdfSize = Math.max(3.6, colourFit.fontSizeUnits * scaleY * 0.92);
          const colFontName = hasArialBold ? 'Arial-Bold' : 'Helvetica-Bold';
          const prefixW = colourFit.prefixText ? (colourFit.valueStartX - colourFit.colX) * scaleX : 0;
          const valX = x + prefixW;
          const maxLineW = Math.max(20, (colourFit.rightBorderX - colourFit.valueStartX) * scaleX);
          if (colourFit.prefixText) {
            doc.font(colFontName)
              .fontSize(basePdfSize)
              .fillColor(el.color || '#000000')
              .text(colourFit.prefixText, x, y, { width: prefixW + 4, lineBreak: false });
          }
          colourFit.lines.forEach((lineText, idx) => {
            const lineY = idx === 0 ? y : y + colourFit.lineStepUnits * scaleY;
            doc.font(colFontName)
              .fontSize(fitPdfSize)
              .fillColor(el.color || '#000000')
              .text(lineText, valX, lineY, {
                width: maxLineW + 4,
                align: 'left',
                lineBreak: false
              });
          });
        } else {
          const text = resolveFieldText(el.text, item, options).replace(/₹/g, 'Rs.');
          if (el.id === 'el-lot-number' && text.trim() === 'Lot:') continue;
          const isSingleLineVal = typeof el.id === 'string' && el.id.startsWith('val-') && el.id !== 'val-mrp';
          let fontSize = Math.max(3.6, (Number(el.fontSize) || 6.5) * scaleY * 0.92);
          if (isSingleLineVal && text.length > 0) {
            const availW = Math.max(40, Math.min(w, pageWidthPt - x - 4));
            const isBoldPdf = el.fontWeight === 'bold' || el.id === 'val-brand' || el.id === 'val-size';
            const estW = text.length * fontSize * (isBoldPdf ? 0.68 : 0.57);
            if (estW > availW) {
              fontSize = Math.max(4, fontSize * (availW / estW));
            }
          }
          doc.font(el.fontWeight === 'bold' ? 'Helvetica-Bold' : 'Helvetica')
            .fontSize(fontSize)
            .fillColor(el.color || '#000000')
            .text(text, x, y, {
              width: w,
              height: Math.max(8, pageHeightPt - y - 2),
              align: el.textAlign || 'left',
              underline: Boolean(el.underline),
              lineBreak: !isSingleLineVal,
              lineGap: 0
            });
        }
      }
      doc.restore();
    }
  }

  doc.end();

  await new Promise((resolve, reject) => {
    stream.on('finish', resolve);
    stream.on('error', reject);
  });

  return outputPath;
}

function wrapTsplText(text, maxChars) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  const out = [];
  let cur = '';
  for (const w of words) {
    if (!cur) {
      cur = w.slice(0, maxChars);
    } else if ((cur + ' ' + w).length <= maxChars) {
      cur = cur + ' ' + w;
    } else {
      out.push(cur);
      cur = w.slice(0, maxChars);
    }
  }
  if (cur) out.push(cur);
  return out;
}

function pushBoldFont3(lines, x, y, text) {
  const clean = String(text || '').replace(/"/g, '');
  lines.push(`TEXT ${x},${y},"3",0,1,1,"${clean}"`);
  lines.push(`TEXT ${x + 1},${y},"3",0,1,1,"${clean}"`);
}

async function buildLabelSvg(item, template, W, H, options = {}) {
  const scaleX = W / 350;
  const scaleY = H / 250;
  const labelCode = String(options.labelCode || '').trim().toUpperCase();
  const includeBarcodeImage = options.includeBarcodeImage !== false;
  const rawElements = (template?.elements && template.elements.length > 0)
    ? template.elements
    : APPROVED_LABEL_ELEMENTS;
  const baseElements = rawElements.filter((el) => el.type !== 'qrcode');
  const colourFit = computeItemColourFit(item, baseElements, template, options.printerConfig, options);
  if (colourFit.overflow) {
    throw new Error(`${item?.skuCode || 'SKU'}: ${colourFit.error}`);
  }
  const elements = applyColourLayoutShift(baseElements, colourFit);

  const composites = [];
  const svgParts = [`<rect x="0" y="0" width="${W}" height="${H}" fill="#FFFFFF"/>`];
  let nativeBarcodeSpec = null;

  for (const el of elements) {
    const x = Math.round((Number(el.x) || 4) * scaleX);
    const y = Math.round((Number(el.y) || 4) * scaleY);
    const w = Math.round((Number(el.width) || 160) * scaleX);
    const h = Math.round((Number(el.height) || 20) * scaleY);

    if (el.type === 'barcode') {
      const bcVal = resolveFieldText(el.text || '{{barcodeValue}}', item, options);
      const bcType = el.barcodeType || item.barcodeType || 'CODE128';
      const check = validateBarcodeValue(bcVal, bcType);
      const finalType = check.valid ? check.type : 'CODE128';
      const showHumanText = el.showText !== false;
      const textH = showHumanText ? Math.round(14 * scaleY) : 0;
      const barH = Math.max(20, h - textH);

      if (includeBarcodeImage) {
        let bcBuf;
        try {
          bcBuf = await generateBarcodePng(bcVal || item.skuCode || '000000', finalType, { includeText: false, scale: 3, height: 14 });
        } catch {
          bcBuf = await generateBarcodePng(item.skuCode || '000000', 'CODE128', { includeText: false, scale: 3, height: 14 });
        }
        const resized = await sharp(bcBuf)
          .resize(w, barH, { fit: 'fill', background: '#FFFFFF', kernel: 'nearest' })
          .threshold(180)
          .toBuffer();
        composites.push({ input: resized, left: x, top: y });
      } else {
        // Reserve clean white space for native TSPL BARCODE command (no bolding on barcode bars)
        const cleanVal = String(bcVal || item.skuCode || '000000').replace(/"/g, '');
        const modules = cleanVal.length * 11 + 35;
        const barNarrow = modules * 2 <= w ? 2 : 1;
        const bcDots = modules * barNarrow;
        const bcX = Math.max(x, Math.round(x + (w - bcDots) / 2));
        nativeBarcodeSpec = { x: bcX, y, height: barH, narrow: barNarrow, wide: barNarrow, value: cleanVal };
      }

      if (showHumanText) {
        const bcFontSize = Math.max(11, Math.round(10.5 * scaleY));
        svgParts.push(
          `<text x="${x + w / 2}" y="${y + barH + bcFontSize}" font-family="'Helvetica', 'Arial', sans-serif" font-size="${bcFontSize}" font-weight="bold" text-anchor="middle" fill="#000000">${escapeXml(bcVal)}</text>`
        );
      }
    } else if (el.type === 'rect') {
      svgParts.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#FFFFFF" stroke="#000000" stroke-width="2" shape-rendering="crispEdges"/>`);
      if (labelCode && (el.id === 'el-empty-box' || el.id === 'ap-empty-box' || (el.label || '').toLowerCase().includes('box'))) {
        const fontSize = Math.round(h * 0.56);
        svgParts.push(
          `<text x="${x + w / 2}" y="${y + h / 2 + fontSize * 0.35}" font-family="'Helvetica', 'Arial', sans-serif" font-size="${fontSize}" font-weight="bold" text-anchor="middle" fill="#000000">${escapeXml(labelCode)}</text>`
        );
      }
    } else if (el.type === 'line') {
      svgParts.push(`<line x1="${x}" y1="${y}" x2="${x + w}" y2="${y}" stroke="#000000" stroke-width="1.5" shape-rendering="crispEdges"/>`);
    } else if (el.id === 'val-col') {
      const baseSvgSize = Math.max(10, Math.round((Number(el.fontSize) || 12.5) * scaleY * 1.02));
      const fitSvgSize = (!colourFit.isShrunk && !colourFit.isTwoLine)
        ? baseSvgSize
        : Number((colourFit.fontSizeUnits * scaleY).toFixed(2));
      const weight = colourFit.isBold ? 'bold' : 'normal';
      const baseline1 = y + baseSvgSize;
      if (colourFit.prefixText) {
        svgParts.push(
          `<text x="${x}" y="${baseline1}" font-family="'Arial', 'Helvetica', sans-serif" font-size="${baseSvgSize}" font-weight="${weight}" text-anchor="start" fill="#000000">:</text>`
        );
      }
      const valX = Number((colourFit.valueStartX * scaleX).toFixed(2));
      colourFit.lines.forEach((lineText, idx) => {
        if (!lineText) return;
        const ly = idx === 0
          ? baseline1
          : Number((baseline1 + colourFit.lineStepUnits * scaleY).toFixed(2));
        svgParts.push(
          `<text x="${valX}" y="${ly}" font-family="'Arial', 'Helvetica', sans-serif" font-size="${fitSvgSize}" font-weight="${weight}" text-anchor="start" fill="#000000">${escapeXml(lineText)}</text>`
        );
      });
    } else {
      const text = resolveFieldText(el.text, item, options);
      if (el.id === 'el-lot-number' && text.trim() === 'Lot:') continue;
      if (!text.trim()) continue;
      const isSingleLineVal = typeof el.id === 'string' && el.id.startsWith('val-') && el.id !== 'val-mrp';
      let fontSize = Math.max(10, Math.round((Number(el.fontSize) || 8.2) * scaleY * 1.02));
      const isBold = el.id === 'lbl-brand' || el.id === 'val-brand' || el.id === 'lbl-size' || el.id === 'val-size' || el.id === 'lbl-col' || el.id === 'el-code-13' || el.fontWeight === 'bold';
      const isMedium = el.id === 'lbl-art' || el.id === 'val-art' || el.fontWeight === '500';
      const weight = isBold ? 'bold' : isMedium ? '500' : 'normal';
      const anchor = el.textAlign === 'right' ? 'end' : el.textAlign === 'center' ? 'middle' : 'start';
      const textX = el.textAlign === 'right' ? x + w : el.textAlign === 'center' ? x + w / 2 : x;
      const decoAttr = el.underline ? ' text-decoration="underline"' : '';

      let wrappedLines = [];
      if (isSingleLineVal) {
        const availW = Math.max(60, Math.min(w, W - x - Math.round(8 * scaleX)));
        const charFactor = isBold ? 0.68 : 0.57;
        const estW = text.length * fontSize * charFactor;
        if (estW > availW) {
          fontSize = Math.max(9, Math.floor(fontSize * (availW / estW)));
        }
        wrappedLines = [text];
      } else {
        const avgCharW = fontSize * 0.54;
        const maxChars = Math.max(10, Math.floor(w / avgCharW));
        const words = text.split(/\s+/);
        let cur = '';
        for (const word of words) {
          if ((cur + ' ' + word).trim().length <= maxChars) {
            cur = (cur + ' ' + word).trim();
          } else {
            if (cur) wrappedLines.push(cur);
            cur = word;
          }
        }
        if (cur) wrappedLines.push(cur);
      }

      wrappedLines.forEach((line, idx) => {
        const ly = y + fontSize + idx * Math.round(fontSize * 1.18);
        const prefix = idx === 0 && el.boldPrefix && line.startsWith(el.boldPrefix) ? el.boldPrefix : '';
        if (prefix) {
          const rest = line.slice(prefix.length);
          svgParts.push(
            `<text x="${textX}" y="${ly}" font-family="'Helvetica', 'Arial', sans-serif" font-size="${fontSize}" text-anchor="${anchor}" fill="#000000"><tspan font-weight="bold">${escapeXml(prefix)}</tspan><tspan font-weight="${weight}" xml:space="preserve">${escapeXml(rest)}</tspan></text>`
          );
        } else {
          svgParts.push(
            `<text x="${textX}" y="${ly}" font-family="'Helvetica', 'Arial', sans-serif" font-size="${fontSize}" font-weight="${weight}"${decoAttr} text-anchor="${anchor}" fill="#000000">${escapeXml(line)}</text>`
          );
        }
      });
    }
  }

  const svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">${svgParts.join('')}</svg>`;
  return { svg, composites, nativeBarcodeSpec };
}

async function renderTextLayerTsplBitmap(item, template, dotsW, dotsH, options = {}) {
  const widthBytes = Math.ceil(dotsW / 8);
  const alignedW = widthBytes * 8;
  const { svg, nativeBarcodeSpec } = await buildLabelSvg(item, template, alignedW, dotsH, {
    ...options,
    includeBarcodeImage: false
  });

  const { data } = await sharp(Buffer.from(svg))
    .grayscale()
    .threshold(150)
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Pack 1-bit monochrome bitmap for TSPL BITMAP: MSB first, 0 = black dot, 1 = white dot
  const bitmapBuf = Buffer.alloc(widthBytes * dotsH, 0xFF);
  for (let row = 0; row < dotsH; row++) {
    const rowPixelOffset = row * alignedW;
    const rowByteOffset = row * widthBytes;
    for (let bx = 0; bx < widthBytes; bx++) {
      let byteVal = 0;
      for (let bit = 0; bit < 8; bit++) {
        const px = data[rowPixelOffset + bx * 8 + bit];
        if (px >= 128) {
          byteVal |= (1 << (7 - bit));
        }
      }
      bitmapBuf[rowByteOffset + bx] = byteVal;
    }
  }

  return { bitmapBuf, widthBytes, dotsH, nativeBarcodeSpec };
}

async function generateTsplCommands(items, template, printerConfig, options = {}) {
  const widthMm = template?.labelWidthMm || printerConfig?.widthMm || 70;
  const heightMm = template?.labelHeightMm || printerConfig?.heightMm || 50;
  const gapMm = printerConfig?.gapMm ?? template?.rowGapMm ?? 3;
  const speed = Math.min(15, Math.max(1, Number(options.speed ?? printerConfig?.speed ?? 15)));
  const darkness = Math.min(20, Math.max(0, Number(options.darkness ?? printerConfig?.darkness ?? 20)));
  const dpi = printerConfig?.resolutionDpi || 203;
  const dotsPerMm = dpi === 203 ? 8 : dpi / 25.4;
  const dotsW = Math.round(widthMm * dotsPerMm);
  const dotsH = Math.round(heightMm * dotsPerMm);
  const direction = options.rotate180 ? 0 : 1;
  const copies = Math.max(1, Number(options.copies) || 1);

  const header = [
    `SIZE ${widthMm} mm, ${heightMm} mm`,
    `GAP ${gapMm} mm, 0 mm`,
    `SPEED ${speed}`,
    `DENSITY ${darkness}`,
    `DIRECTION ${direction}`,
    `REFERENCE ${Math.round((printerConfig?.offsetXMm || 0) * dotsPerMm)},${Math.round((printerConfig?.offsetYMm || 0) * dotsPerMm)}`
  ].join('\r\n') + '\r\n';

  const chunks = [Buffer.from(header, 'ascii')];
  const previewLines = [header.trimEnd()];

  for (const item of items) {
    const qty = Math.max(1, Number(item.quantity) || 1);
    const { bitmapBuf, widthBytes, nativeBarcodeSpec } = await renderTextLayerTsplBitmap(item, template, dotsW, dotsH, { ...options, dpi, printerConfig });

    chunks.push(Buffer.from(`CLS\r\nBITMAP 0,0,${widthBytes},${dotsH},0,`, 'ascii'));
    chunks.push(bitmapBuf);
    chunks.push(Buffer.from('\r\n', 'ascii'));

    previewLines.push('CLS');
    previewLines.push(`BITMAP 0,0,${widthBytes},${dotsH},0,<${bitmapBuf.length} bytes Extra-Bold/Medium-Bold monochrome bitmap>`);

    if (nativeBarcodeSpec) {
      const bcCmd = `BARCODE ${nativeBarcodeSpec.x},${nativeBarcodeSpec.y},"128",${nativeBarcodeSpec.height},0,0,${nativeBarcodeSpec.narrow},${nativeBarcodeSpec.wide},"${nativeBarcodeSpec.value}"`;
      chunks.push(Buffer.from(`${bcCmd}\r\n`, 'ascii'));
      previewLines.push(bcCmd);
    }

    const printCmd = `PRINT ${qty},${copies}`;
    chunks.push(Buffer.from(`${printCmd}\r\n`, 'ascii'));
    previewLines.push(printCmd);
  }

  return {
    buffer: Buffer.concat(chunks),
    previewText: previewLines.join('\r\n') + '\r\n'
  };
}

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

async function generateLabelPng(item, template, outputPath, options = {}) {
  const widthMm = template?.labelWidthMm || 70;
  const heightMm = template?.labelHeightMm || 50;
  // Native 203 DPI (8 px/mm => 560 x 400 px for 70x50mm) so Windows GDI+ never downscales/drops thin strokes
  const W = Math.round(widthMm * 8);
  const H = Math.round(heightMm * 8);
  const { svg, composites } = await buildLabelSvg(item, template, W, H, {
    ...options,
    includeBarcodeImage: true
  });
  let pipeline = sharp(Buffer.from(svg)).composite(composites).threshold(165);
  if (options.rotate180) {
    pipeline = pipeline.rotate(180);
  }
  await pipeline.png({ dpi: 203, palette: false }).toFile(outputPath);
  return outputPath;
}

async function generateDarknessTestTspl(item, template, printerConfig, options = {}) {
  const levels = Array.isArray(options.densityLevels) && options.densityLevels.length > 0
    ? options.densityLevels.map((d) => Math.min(15, Math.max(0, Number(d) || 12)))
    : [10, 12, 14, 15];

  const buffers = [];
  const previews = [];
  for (const density of levels) {
    const res = await generateTsplCommands([{ ...item, quantity: 1 }], template, printerConfig, {
      ...options,
      copies: 1,
      darkness: density
    });
    buffers.push(res.buffer);
    previews.push(res.previewText);
  }

  return {
    buffer: Buffer.concat(buffers),
    previewText: previews.join('')
  };
}

module.exports = { generateLabelsPdf, generateTsplCommands, generateDarknessTestTspl, generateLabelPng, resolveFieldText, validateItemsColourFit, APPROVED_LABEL_ELEMENTS, DARKNESS_TEST_LEVELS: [10, 12, 14, 15] };
