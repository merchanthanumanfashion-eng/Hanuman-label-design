# HANUMAN FASHION | THREADSTOCK
**Garment Product Intelligence & Smart Label Printing System**

## Overview
THREADSTOCK converts Hanuman Fashion's `TVSE FILES.zip` archive into a centralized MongoDB-backed garment product intelligence, visual cataloguing, and smart thermal label printing platform.

### Imported Company Data Summary
- **9 Brands:** Roadster, Mast & Harbour, Reslag, Cazzba, Carbonn Cloth, Maruthi Fashion, Sztori, Moda Rapido, Rough & Ready
- **3,914 Total Files Processed** (3,759 `.lsdx` label designs including nested ZIP, 7 `.xlsx` workbooks, 72 `.jpg` product photos, 75 `.url` shortcuts)
- **343 Unique Styles** & **3,863 SKUs** across **107 Colours** and **18 Sizes**

## Architecture
- **Frontend (`frontend/`):** React 18, Vite, React Router v6, Axios, Lucide React, JsBarcode, QRCode, Socket.IO Client
- **Backend (`backend/`):** Node.js, Express.js, Mongoose (with automatic `MongoMemoryServer` fallback if local `mongod` is offline), Multer, JSZip, `fast-xml-parser`, `xlsx`, `exceljs`, `sharp`, `bwip-js`, `qrcode`, `pdfkit`, Socket.IO

## Quick Start
1. **Configure Environment:** Copy `backend/.env.example` to `backend/.env` if needed.
2. **Import TVSE Archive:**
   ```bash
   npm run import:tvse
   ```
3. **Build Frontend & Start Backend:**
   ```bash
   npm run build:frontend
   cd backend && npm start
   ```
   Or run development servers separately:
   - Backend: `npm run dev:backend` (http://localhost:5000)
   - Frontend: `npm run dev:frontend` (http://localhost:5173)

## Default Roles
- **Admin:** `admin` / `admin123` (Full access: import, edit catalog, manage templates/printers/users)
- **Operator:** `operator` / `operator123` (Search catalog, print individual & bulk labels)
- **Read-Only:** `viewer` / `viewer123` (Browse catalog, analytics, reports)

## Key REST API Endpoints
- `POST /api/auth/login`, `GET /api/auth/me`, `GET/POST/PATCH /api/auth/users`
- `GET /api/catalog/brands`, `/categories`, `/styles`, `/styles/:id`, `/skus`, `/search`, `/filters`
- `GET /api/images`, `POST /api/images/upload`
- `GET/POST/PATCH /api/labels/templates`, `GET /api/labels/templates/:id/download-lsdx`, `GET /api/labels/barcode`, `POST /api/labels/print`, `GET /api/labels/print-jobs`, `POST /api/labels/bulk-excel-validate`
- `GET /api/imports/jobs`, `POST /api/imports/tvse-default`, `POST /api/imports/upload`, `GET /api/imports/jobs/:jobId/report`
- `GET /api/reports/overview`, `/export/excel`, `/export/pdf`, `/backup`, `/audit-logs`
- `GET/POST/PATCH /api/printers`
