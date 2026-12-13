import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import MainLayout from './layouts/MainLayout';
import LoginPage from './pages/LoginPage';
import OverviewPage from './pages/OverviewPage';
import BrandUniversePage from './pages/BrandUniversePage';
import CategoryExplorerPage from './pages/CategoryExplorerPage';
import ProductCataloguePage from './pages/ProductCataloguePage';
import ProductDetailPage from './pages/ProductDetailPage';
import SkuExplorerPage from './pages/SkuExplorerPage';
import ProductImagesPage from './pages/ProductImagesPage';
import LabelStudioPage from './pages/LabelStudioPage';
import BulkPrintPage from './pages/BulkPrintPage';
import PrintHistoryPage from './pages/PrintHistoryPage';
import ImportCentrePage from './pages/ImportCentrePage';
import ReportsPage from './pages/ReportsPage';
import SettingsPage from './pages/SettingsPage';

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

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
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
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
