const bcrypt = require('bcryptjs');
const User = require('../models/User');
const PrinterConfig = require('../models/PrinterConfig');

async function seedDefaults() {
  const existingAdmin = await User.findOne({ username: 'admin' });
  if (!existingAdmin) {
    const users = [
      {
        username: 'admin',
        email: 'admin@hanumanfashion.in',
        passwordHash: await bcrypt.hash('admin123', 10),
        fullName: 'Hanuman Admin',
        role: 'admin'
      },
      {
        username: 'operator',
        email: 'operator@hanumanfashion.in',
        passwordHash: await bcrypt.hash('operator123', 10),
        fullName: 'Label Print Operator',
        role: 'operator'
      },
      {
        username: 'viewer',
        email: 'viewer@hanumanfashion.in',
        passwordHash: await bcrypt.hash('viewer123', 10),
        fullName: 'Catalogue Viewer',
        role: 'readonly'
      }
    ];
    await User.insertMany(users);
    console.log('[Seed] Created default users: admin, operator, viewer');
  }

  const printerCount = await PrinterConfig.countDocuments({});
  if (printerCount === 0) {
    await PrinterConfig.insertMany([
      {
        name: 'TSC TSPL-N (203 dpi)',
        model: 'TSC TSPL-N (203 dpi)',
        connectionType: 'browser_pdf',
        resolutionDpi: 203,
        widthMm: 70,
        heightMm: 50,
        darkness: 20,
        speed: 15,
        gapMm: 3,
        isDefault: true
      },
      {
        name: 'Zenpert TSPL-N (203 dpi)',
        model: 'Zenpert TSPL-N (203 dpi)',
        connectionType: 'tspl_usb_bridge',
        resolutionDpi: 203,
        widthMm: 70,
        heightMm: 50,
        darkness: 20,
        speed: 15,
        gapMm: 3,
        isDefault: false
      }
    ]);
    console.log('[Seed] Created default thermal printer configurations');
  }
}

module.exports = { seedDefaults };
