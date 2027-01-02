import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { SystemConfigProvider } from './providers/SystemConfigProvider.js';
import { AuthProvider, useAuth } from './providers/AuthProvider.js';
import { GlobalToastProvider } from './providers/GlobalToastProvider.js';
import { ConfirmModalProvider } from './providers/ConfirmModalProvider.js';
import { AdminShell } from './components/AdminShell.js';
import { AttendanceGate } from './components/AttendanceGate.js';
import { Md3ControlOverlay } from './components/Md3ControlOverlay.js';
import {
  isNativeApp,
  notifyNativeRoute,
  setNativePullToRefresh,
  syncNativeTheme,
} from './lib/nativeBridge.js';

const LoginPage = lazy(() => import('./pages/LoginPage.js').then((m) => ({ default: m.LoginPage })));
const CustomerPortalPage = lazy(() =>
  import('./pages/CustomerPortalPage.js').then((m) => ({ default: m.CustomerPortalPage })),
);
const SetupWizardPage = lazy(() =>
  import('./pages/SetupWizardPage.js').then((m) => ({ default: m.SetupWizardPage })),
);
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage.js').then((m) => ({ default: m.DashboardPage })),
);
const CustomersPage = lazy(() =>
  import('./pages/CustomersPage.js').then((m) => ({ default: m.CustomersPage })),
);
const ReceiptsPage = lazy(() =>
  import('./pages/ReceiptsPage.js').then((m) => ({ default: m.ReceiptsPage })),
);
const ReportsPage = lazy(() =>
  import('./pages/ReportsPage.js').then((m) => ({ default: m.ReportsPage })),
);
const ServicesPage = lazy(() =>
  import('./pages/ServicesPage.js').then((m) => ({ default: m.ServicesPage })),
);
const InstallationsPage = lazy(() =>
  import('./pages/InstallationsPage.js').then((m) => ({ default: m.InstallationsPage })),
);
const InstallationEditorPage = lazy(() =>
  import('./pages/InstallationEditorPage.js').then((m) => ({ default: m.InstallationEditorPage })),
);
const MessagesPage = lazy(() =>
  import('./pages/MessagesPage.js').then((m) => ({ default: m.MessagesPage })),
);
const MailPage = lazy(() => import('./pages/MailPage.js').then((m) => ({ default: m.MailPage })));
const AutomationPage = lazy(() =>
  import('./pages/AutomationPage.js').then((m) => ({ default: m.AutomationPage })),
);
const PublicInstallationPage = lazy(() =>
  import('./pages/PublicInstallationPage.js').then((m) => ({ default: m.PublicInstallationPage })),
);
const PublicSuspensionPage = lazy(() =>
  import('./pages/PublicSuspensionPage.js').then((m) => ({ default: m.PublicSuspensionPage })),
);
const PublicReceiptPage = lazy(() =>
  import('./pages/PublicReceiptPage.js').then((m) => ({ default: m.PublicReceiptPage })),
);
const PublicStaffProfilePage = lazy(() =>
  import('./pages/PublicStaffProfilePage.js').then((m) => ({ default: m.PublicStaffProfilePage })),
);
const PublicDniPortalPage = lazy(() =>
  import('./pages/PublicDniPortalPage.js').then((m) => ({ default: m.PublicDniPortalPage })),
);
const HrAttendancePage = lazy(() =>
  import('./pages/HrAttendancePage.js').then((m) => ({ default: m.HrAttendancePage })),
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage.js').then((m) => ({ default: m.SettingsPage })),
);
const MapsPage = lazy(() => import('./pages/MapsPage.js').then((m) => ({ default: m.MapsPage })));
const InventoryPage = lazy(() =>
  import('./pages/InventoryPage.js').then((m) => ({ default: m.InventoryPage })),
);
const BackpackPage = lazy(() =>
  import('./pages/BackpackPage.js').then((m) => ({ default: m.BackpackPage })),
);
const NetworkPage = lazy(() =>
  import('./pages/NetworkPage.js').then((m) => ({ default: m.NetworkPage })),
);
const TechnicianAppPage = lazy(() =>
  import('./pages/TechnicianAppPage.js').then((m) => ({ default: m.TechnicianAppPage })),
);

function RouteLoader() {
  return (
    <div
      className="min-h-[40vh] flex items-center justify-center"
      style={{ color: 'var(--text-primary)' }}
    >
      <Loader2 className="w-5 h-5 animate-spin opacity-60" />
    </div>
  );
}

function getHomePath(user: { accountType?: string; role?: { slug: string } } | null) {
  if (!user) return '/login';
  if (user.accountType === 'customer') return '/portal';
  if (user.role?.slug === 'technician') return '/technician';
  return '/';
}

function AppRoutes() {
  const { user, loading, needsSetup } = useAuth();

  if (loading) {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
      >
        <Loader2 className="w-5 h-5 animate-spin opacity-60" />
      </div>
    );
  }

  return (
    <Suspense fallback={<RouteLoader />}>
      <Routes>
        <Route path="/actas/:token" element={<PublicInstallationPage />} />
      <Route path="/corte/:tenantSlug" element={<PublicSuspensionPage />} />
      <Route path="/recibos/:token" element={<PublicReceiptPage />} />
      <Route path="/personal/:token" element={<PublicStaffProfilePage />} />
      <Route path="/consulta/contrato" element={<PublicDniPortalPage mode="contract" />} />
      <Route path="/consulta/recibos" element={<PublicDniPortalPage mode="receipts" />} />
      <Route path="/consulta/actas" element={<PublicDniPortalPage mode="installations" />} />
      <Route
        path="/setup"
        element={needsSetup ? <SetupWizardPage /> : <Navigate to={user ? '/' : '/login'} replace />}
      />
      <Route
        path="/login"
        element={
          needsSetup ? (
            <Navigate to="/setup" replace />
          ) : user ? (
            <Navigate to={getHomePath(user)} replace />
          ) : (
            <LoginPage />
          )
        }
      />
      <Route
        path="/portal"
        element={
          needsSetup ? (
            <Navigate to="/setup" replace />
          ) : !user ? (
            <Navigate to="/login" replace />
          ) : user.accountType === 'customer' ? (
            <CustomerPortalPage />
          ) : (
            <Navigate to={getHomePath(user)} replace />
          )
        }
      />
      <Route
        path="/technician"
        element={
          needsSetup ? (
            <Navigate to="/setup" replace />
          ) : !user ? (
            <Navigate to="/login" replace />
          ) : user.role.slug === 'technician' ? (
            <AttendanceGate>
              <TechnicianAppPage />
            </AttendanceGate>
          ) : (
            <Navigate to={getHomePath(user)} replace />
          )
        }
      />
      <Route
        path="/installations/new"
        element={
          needsSetup ? (
            <Navigate to="/setup" replace />
          ) : !user ? (
            <Navigate to="/login" replace />
          ) : user.role.slug === 'technician' ? (
            <div className="min-h-screen p-4 sm:p-6" style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}>
              <div className="max-w-4xl mx-auto">
                <InstallationEditorPage />
              </div>
            </div>
          ) : (
            <AdminShell>
              <InstallationEditorPage />
            </AdminShell>
          )
        }
      />
      <Route
        path="/installations/:id/edit"
        element={
          needsSetup ? (
            <Navigate to="/setup" replace />
          ) : !user ? (
            <Navigate to="/login" replace />
          ) : user.role.slug === 'technician' ? (
            <div className="min-h-screen p-4 sm:p-6" style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}>
              <div className="max-w-4xl mx-auto">
                <InstallationEditorPage />
              </div>
            </div>
          ) : (
            <AdminShell>
              <InstallationEditorPage />
            </AdminShell>
          )
        }
      />
      <Route
        path="/*"
        element={
          needsSetup ? (
            <Navigate to="/setup" replace />
          ) : !user ? (
            <Navigate to="/login" replace />
          ) : user.accountType === 'customer' || user.role.slug === 'technician' ? (
            <Navigate to={getHomePath(user)} replace />
          ) : (
            <AttendanceGate>
              <AdminShell>
                <Routes>
                  <Route path="/" element={<DashboardPage />} />
                <Route path="/customers" element={<CustomersPage />} />
                <Route path="/receipts" element={<ReceiptsPage />} />
                <Route path="/reports" element={<ReportsPage />} />
                <Route path="/services" element={<ServicesPage />} />
                <Route path="/installations" element={<InstallationsPage />} />
                <Route path="/inventory" element={<InventoryPage />} />
                <Route path="/backpack" element={<BackpackPage />} />
                <Route path="/network" element={<NetworkPage />} />
                <Route path="/maps" element={<MapsPage />} />
                <Route path="/messages" element={<MessagesPage />} />
                <Route path="/mail" element={<MailPage />} />
                <Route path="/automation" element={<AutomationPage />} />
                <Route path="/rrhh" element={<HrAttendancePage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </AdminShell>
            </AttendanceGate>
          )
        }
      />
      </Routes>
    </Suspense>
  );
}

function NativeBridgeSync() {
  const location = useLocation();

  // Disable native APK pull-to-refresh globally so downward scroll gestures never reload accidentally
  useEffect(() => {
    const disablePull = () => {
      setNativePullToRefresh(false);
    };
    disablePull();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        disablePull();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useEffect(() => {
    setNativePullToRefresh(false);
    if (!isNativeApp()) return;
    notifyNativeRoute(`/admin${location.pathname}${location.search}`);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!isNativeApp()) return;
    const sync = () => {
      syncNativeTheme(document.documentElement.classList.contains('dark'));
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    return () => observer.disconnect();
  }, []);

  return null;
}

export function App() {
  return (
    <BrowserRouter basename="/admin">
      <NativeBridgeSync />
      <SystemConfigProvider>
        <GlobalToastProvider>
          <ConfirmModalProvider>
            <AuthProvider>
              <AppRoutes />
              <Md3ControlOverlay />
            </AuthProvider>
          </ConfirmModalProvider>
        </GlobalToastProvider>
      </SystemConfigProvider>
    </BrowserRouter>
  );
}
