const PDFDocument = require('pdfkit');
const { generateBarcodePngBuffer, validateBarcodeValue } = require('./barcodeService');

const MM_TO_PT = 2.83465;

function mmToPt(mm) {
  return mm * MM_TO_PT;
}

async function generateLabelsPdfBuffer({ items, template, printerConfig }) {
  const widthMm = template?.labelWidthMm || printerConfig?.labelWidthMm || 70;
  const heightMm = template?.labelHeightMm || printerConfig?.labelHeightMm || 50;
  const pageWidth = mmToPt(widthMm);
  const pageHeight = mmToPt(heightMm);

  const doc = new PDFDocument({
    size: [pageWidth, pageHeight],
    margin: 0,
    autoFirstPage: false,
  });

  const chunks = [];
  doc.on('data', (c) => chunks.push(c));

  const done = new Promise((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  for (const item of items) {
    const copies = Math.max(1, Number(item.quantity) || 1);
    const barcodeType = item.barcodeType || 'CODE128';
    const barcodeValue = item.barcodeValue || item.skuCode || item.sellerSkuCode;

    let barcodePng = null;
    if (barcodeValue && validateBarcodeValue(barcodeType, barcodeValue).valid) {
      try {
        barcodePng = await generateBarcodePngBuffer(barcodeType, barcodeValue);
      } catch (_) {}
    }

    for (let c = 0; c < copies; c++) {
      doc.addPage({ size: [pageWidth, pageHeight], margin: 0 });
      doc.rect(4, 4, pageWidth - 8, pageHeight - 8).lineWidth(0.6).stroke('#121316');

      const pad = 10;
      let y = 10;

      // Brand Header
      doc.font('Helvetica-Bold').fontSize(9).fillColor('#121316');
      doc.text((item.brandName || 'HANUMAN FASHION').toUpperCase(), pad, y, { width: pageWidth - pad * 2 });
      y += 12;

      // Style & Article
      doc.font('Helvetica').fontSize(7).fillColor('#4B5563');
      doc.text(`STYLE: ${item.styleId || '-'}  |  ${item.articleType || 'GARMENT'}`, pad, y, { width: pageWidth - pad * 2 });
      y += 10;

      // Colour & Size
      doc.font('Helvetica-Bold').fontSize(8).fillColor('#121316');
      doc.text(`SIZE: ${item.size || '-'}    COLOUR: ${item.colour || '-'}`, pad, y, { width: pageWidth - pad * 2 });
      y += 12;

      // MRP
      if (item.mrp) {
        doc.font('Helvetica-Bold').fontSize(10).fillColor('#121316');
        doc.text(`MRP Rs. ${item.mrp}.00 (Incl. of all taxes)`, pad, y, { width: pageWidth - pad * 2 });
        y += 14;
      } else {
        y += 6;
      }

      // Barcode
      if (barcodePng) {
        const bcWidth = pageWidth - pad * 2;
        const bcHeight = 38;
        doc.image(barcodePng, pad, y, { fit: [bcWidth, bcHeight], align: 'center' });
        y += bcHeight + 3;
      } else {
        doc.font('Helvetica-Bold').fontSize(8).text(barcodeValue || 'NO BARCODE', pad, y + 10);
        y += 28;
      }

      // Footer SKU & Seller SKU
      doc.font('Helvetica').fontSize(6.5).fillColor('#374151');
      doc.text(`SKU: ${item.skuCode || '-'}  |  SELLER SKU: ${item.sellerSkuCode || '-'}`, pad, pageHeight - 16, {
        width: pageWidth - pad * 2,
        align: 'center',
      });
    }
  }

  doc.end();
  return done;
}

function generateTsplCommands({ items, template, printerConfig }) {
  const widthMm = template?.labelWidthMm || printerConfig?.labelWidthMm || 70;
  const heightMm = template?.labelHeightMm || printerConfig?.labelHeightMm || 50;
  const gapMm = printerConfig?.gapMm ?? 3;
  const speed = printerConfig?.speed ?? 4;
  const darkness = printerConfig?.darkness ?? 8;

  const lines = [
    `SIZE ${widthMm} mm, ${heightMm} mm`,
    `GAP ${gapMm} mm, 0 mm`,
    `SPEED ${speed}`,
    `DENSITY ${darkness}`,
    `DIRECTION 1`,
  ];

  for (const item of items) {
    const qty = Math.max(1, Number(item.quantity) || 1);
    const sku = item.skuCode || item.sellerSkuCode || '';
    lines.push('CLS');
    lines.push(`TEXT 30,25,"3",0,1,1,"${(item.brandName || '').replace(/"/g, '')}"`);
    lines.push(`TEXT 30,60,"2",0,1,1,"STYLE: ${(item.styleId || '').replace(/"/g, '')}"`);
    lines.push(`TEXT 30,90,"2",0,1,1,"SIZE: ${item.size || '-'}  CLR: ${item.colour || '-'}"`);
    if (item.mrp) {
      lines.push(`TEXT 30,120,"3",0,1,1,"MRP Rs.${item.mrp}.00"`);
    }
    if (sku) {
      lines.push(`BARCODE 30,165,"128",80,1,0,2,2,"${sku.replace(/"/g, '')}"`);
    }
    lines.push(`PRINT 1,${qty}`);
  }

  return lines.join('\r\n');
}

module.exports = { generateLabelsPdfBuffer, generateTsplCommands };
