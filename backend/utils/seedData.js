const bcrypt = require('bcryptjs');
const User = require('../models/User');
const PrinterConfig = require('../models/PrinterConfig');
const LabelTemplate = require('../models/LabelTemplate');

async function seedDefaults() {
  const userCount = await User.countDocuments();
  if (userCount === 0) {
    const hash = (pw) => bcrypt.hashSync(pw, 10);
    await User.insertMany([
      { name: 'Hanuman Admin', email: 'admin@hanumanfashion.com', passwordHash: hash('Admin@123'), role: 'admin' },
      { name: 'Floor Operator', email: 'operator@hanumanfashion.com', passwordHash: hash('Operator@123'), role: 'operator' },
      { name: 'Catalog Viewer', email: 'viewer@hanumanfashion.com', passwordHash: hash('Viewer@123'), role: 'readonly' },
    ]);
  }

  const printerCount = await PrinterConfig.countDocuments();
  if (printerCount === 0) {
    await PrinterConfig.insertMany([
      {
        name: 'TSC TSPL-N (203 dpi)',
        model: 'TSC TSPL-N (203 dpi)',
        resolutionDpi: 203,
        labelWidthMm: 70,
        labelHeightMm: 50,
        darkness: 8,
        speed: 4,
        orientation: 'portrait',
        gapMm: 3,
        connectionType: 'browser_pdf',
        isDefault: true,
      },
      {
        name: 'Zenpert TSPL-N (203 dpi)',
        model: 'Zenpert TSPL-N (203 dpi)',
        resolutionDpi: 203,
        labelWidthMm: 70,
        labelHeightMm: 50,
        darkness: 8,
        speed: 4,
        orientation: 'portrait',
        gapMm: 3,
        connectionType: 'tspl_download',
        isDefault: false,
      },
      {
        name: 'Zenpert 4T200 (203 dpi)',
        model: 'Zenpert 4T200',
        resolutionDpi: 203,
        labelWidthMm: 70,
        labelHeightMm: 50,
        darkness: 9,
        speed: 4,
        orientation: 'portrait',
        gapMm: 3,
        connectionType: 'tspl_download',
        isDefault: false,
      },
    ]);
  }

  const defaultTpl = await LabelTemplate.findOne({ isDefault: true });
  if (!defaultTpl) {
    await LabelTemplate.create({
      templateName: 'THREADSTOCK Standard 70x50 Garment Tag',
      templateType: 'default',
      brandName: 'ALL',
      printerModel: 'TSC TSPL-N (203 dpi)',
      printerResolution: 203,
      labelWidthMm: 70,
      labelHeightMm: 50,
      labelOrientation: 'landscape',
      lsdxSupportLevel: 'full_editor',
      isDefault: true,
      elements: [
        { id: 'el-brand', type: 'field', fieldKey: 'brandName', label: 'Brand Name', x: 14, y: 12, width: 220, height: 22, fontSize: 13, fontWeight: 'bold' },
        { id: 'el-style', type: 'field', fieldKey: 'styleId', label: 'Style ID', x: 14, y: 36, width: 220, height: 18, fontSize: 10, fontWeight: 'normal' },
        { id: 'el-article', type: 'field', fieldKey: 'articleType', label: 'Article Type', x: 14, y: 54, width: 120, height: 16, fontSize: 9, fontWeight: 'normal' },
        { id: 'el-size', type: 'field', fieldKey: 'size', label: 'Size', x: 14, y: 74, width: 90, height: 20, fontSize: 11, fontWeight: 'bold' },
        { id: 'el-colour', type: 'field', fieldKey: 'colour', label: 'Colour', x: 114, y: 74, width: 120, height: 20, fontSize: 11, fontWeight: 'bold' },
        { id: 'el-mrp', type: 'field', fieldKey: 'mrp', label: 'MRP Rs.', x: 14, y: 98, width: 220, height: 22, fontSize: 12, fontWeight: 'bold' },
        { id: 'el-barcode', type: 'barcode', fieldKey: 'skuCode', label: 'SKU Barcode', x: 14, y: 124, width: 230, height: 52, barcodeType: 'CODE128' },
        { id: 'el-sku', type: 'field', fieldKey: 'skuCode', label: 'SKU Code', x: 14, y: 180, width: 230, height: 16, fontSize: 8, textAlign: 'center' },
      ],
    });
  }
}

module.exports = { seedDefaults };
