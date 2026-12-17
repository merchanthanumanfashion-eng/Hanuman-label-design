import React, { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import MainLayout from './layouts/MainLayout';

const LoginPage = lazy(() => import('./pages/LoginPage'));
const OverviewPage = lazy(() => import('./pages/OverviewPage'));
const BrandUniversePage = lazy(() => import('./pages/BrandUniversePage'));
const CategoryExplorerPage = lazy(() => import('./pages/CategoryExplorerPage'));
const ProductCataloguePage = lazy(() => import('./pages/ProductCataloguePage'));
const ProductDetailPage = lazy(() => import('./pages/ProductDetailPage'));
const SkuExplorerPage = lazy(() => import('./pages/SkuExplorerPage'));
const ProductImagesPage = lazy(() => import('./pages/ProductImagesPage'));
const LabelStudioPage = lazy(() => import('./pages/LabelStudioPage'));
const BulkPrintPage = lazy(() => import('./pages/BulkPrintPage'));
const PrintHistoryPage = lazy(() => import('./pages/PrintHistoryPage'));
const ImportCentrePage = lazy(() => import('./pages/ImportCentrePage'));
const ReportsPage = lazy(() => import('./pages/ReportsPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));

function PageFallback() {
  return (
    <div style={{ padding: 48, textAlign: 'center', color: 'var(--text-secondary)', fontSize: 14 }}>
      Loading workspace...
    </div>
  );
}

function WakingServerBanner() {
  const [waking, setWaking] = useState(false);

  useEffect(() => {
    const handler = (e) => setWaking(Boolean(e.detail));
    window.addEventListener('threadstock:waking', handler);
    return () => window.removeEventListener('threadstock:waking', handler);
  }, []);

  if (!waking) return null;
  return (
    <div
      style={{
        position: 'fixed',
        bottom: 18,
        right: 18,
        zIndex: 9999,
        background: '#181A1F',
        color: '#FFFFFF',
        padding: '10px 16px',
        borderRadius: 8,
        fontSize: 13,
        fontWeight: 600,
        boxShadow: '0 8px 24px rgba(0,0,0,0.22)',
        display: 'flex',
        alignItems: 'center',
        gap: 10
      }}
    >
      <span
        style={{
          width: 10,
          height: 10,
          borderRadius: '50%',
          background: '#38BDF8',
          display: 'inline-block'
        }}
      />
      Waking up server, please wait...
    </div>
  );
}

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div style={{ padding: 48, textAlign: 'center' }}>Loading HANUMAN FASHION | THREADSTOCK...</div>;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

function AdminRoute({ children }) {
  const { user } = useAuth();
  const viewMode = localStorage.getItem('threadstock_view_mode');
  const isAdmin = user?.role === 'admin' && viewMode !== 'user';
  if (!isAdmin) return <Navigate to="/brands" replace />;
  return children;
}

function RoleFallbackRedirect() {
  const { user } = useAuth();
  const viewMode = localStorage.getItem('threadstock_view_mode');
  const isAdmin = user?.role === 'admin' && viewMode !== 'user';
  return <Navigate to={isAdmin ? '/' : '/brands'} replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <WakingServerBanner />
        <Suspense fallback={<PageFallback />}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <MainLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<AdminRoute><OverviewPage /></AdminRoute>} />
              <Route path="brands" element={<BrandUniversePage />} />
              <Route path="categories" element={<CategoryExplorerPage />} />
              <Route path="catalogue" element={<ProductCataloguePage mode="catalogue" />} />
              <Route path="styles" element={<ProductCataloguePage mode="styles" />} />
              <Route path="product/:id" element={<ProductDetailPage />} />
              <Route path="skus" element={<SkuExplorerPage />} />
              <Route path="images" element={<AdminRoute><ProductImagesPage /></AdminRoute>} />
              <Route path="label-studio" element={<LabelStudioPage />} />
              <Route path="bulk-print" element={<BulkPrintPage />} />
              <Route path="print-history" element={<PrintHistoryPage />} />
              <Route path="import-centre" element={<AdminRoute><ImportCentrePage /></AdminRoute>} />
              <Route path="reports" element={<AdminRoute><ReportsPage /></AdminRoute>} />
              <Route path="settings" element={<AdminRoute><SettingsPage /></AdminRoute>} />
              <Route path="*" element={<RoleFallbackRedirect />} />
            </Route>
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}
