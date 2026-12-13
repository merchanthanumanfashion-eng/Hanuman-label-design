require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const cors = require('cors');
const compression = require('compression');
const helmet = require('helmet');
const morgan = require('morgan');
const { Server } = require('socket.io');

const { connectDB } = require('./config/db');
const { seedDefaults } = require('./config/seed');
const Brand = require('./models/Brand');
const { runZipImport } = require('./services/importEngine');

const authRoutes = require('./routes/auth');
const catalogRoutes = require('./routes/catalog');
const imagesRoutes = require('./routes/images');
const labelsRoutes = require('./routes/labels');
const importsRoutes = require('./routes/imports');
const reportsRoutes = require('./routes/reports');
const printersRoutes = require('./routes/printers');
const printAgentRoutes = require('./routes/printAgent');

const app = express();
const server = http.createServer(app);
const allowedOrigins = process.env.CLIENT_ORIGIN
  ? Array.from(new Set([
      ...process.env.CLIENT_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean),
      'https://hanuman-label-design.vercel.app',
      'http://localhost:5173'
    ]))
  : '*';

const io = new Server(server, {
  cors: {
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PATCH', 'DELETE']
  }
});

app.set('io', io);

app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
      imgSrc: ["'self'", 'data:', 'blob:', 'https://res.cloudinary.com', 'https://assets.myntassets.com'],
      connectSrc: ["'self'", 'ws:', 'wss:', 'http://localhost:*', 'https://res.cloudinary.com', 'https://hanuman-label-design.onrender.com', 'wss://hanuman-label-design.onrender.com']
    }
  }
}));
app.use(compression());
app.use(cors({ origin: allowedOrigins }));
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(morgan('dev'));

const uploadsDir = path.resolve(__dirname, 'uploads');
const logsDir = path.resolve(__dirname, 'logs');
for (const d of [uploadsDir, logsDir, path.join(uploadsDir, 'prints'), path.join(uploadsDir, 'images'), path.join(uploadsDir, 'thumbnails')]) {
  if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
}

app.use('/uploads', express.static(uploadsDir));

// API Routes
app.get('/api/health', (req, res) => res.json({
  status: 'ok',
  app: 'HANUMAN FASHION | THREADSTOCK',
  region: process.env.RENDER_REGION || process.env.AWS_REGION || 'local'
}));
app.use('/api/auth', authRoutes);
app.use('/api/catalog', catalogRoutes);
app.use('/api/images', imagesRoutes);
app.use('/api/labels', labelsRoutes);
app.use('/api/imports', importsRoutes);
app.use('/api/reports', reportsRoutes);
app.use('/api/printers', printersRoutes);
app.use('/api/print-agent', printAgentRoutes);

// Serve built React app in production
const frontendDist = path.resolve(__dirname, '../frontend/dist');
if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.get('*', (req, res) => {
    if (!req.path.startsWith('/api') && !req.path.startsWith('/uploads')) {
      res.sendFile(path.join(frontendDist, 'index.html'));
    }
  });
}

io.on('connection', (socket) => {
  console.log('[Socket.IO] Client connected:', socket.id);
});

const PORT = Number(process.env.PORT) || 5000;

async function start() {
  await connectDB();
  await seedDefaults();

  const brandCount = await Brand.countDocuments({});
  if (brandCount === 0) {
    const zipPath = path.resolve(__dirname, '../TVSE FILES.zip');
    if (fs.existsSync(zipPath)) {
      console.log('[Boot] Empty database detected — running initial import of TVSE FILES.zip...');
      const buf = fs.readFileSync(zipPath);
      const job = await runZipImport(buf, 'TVSE FILES.zip', { triggeredBy: 'auto-boot', io, clearExisting: false });
      console.log('[Boot] Initial TVSE import complete:', job.summary);
    }
  }

  server.listen(PORT, () => {
    console.log(`[Server] HANUMAN FASHION | THREADSTOCK running on http://localhost:${PORT}`);
  });
}

start().catch(err => {
  console.error('[Server] Startup failed:', err);
  process.exit(1);
});
