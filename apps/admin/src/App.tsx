import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { SystemConfigProvider } from './providers/SystemConfigProvider.js';
import { AuthProvider, useAuth } from './providers/AuthProvider.js';
import { GlobalToastProvider } from './providers/GlobalToastProvider.js';
import { ConfirmModalProvider } from './providers/ConfirmModalProvider.js';
import { AdminShell } from './components/AdminShell.js';
import { AttendanceGate } from './components/AttendanceGate.js';
import { LoginPage } from './pages/LoginPage.js';
import { CustomerPortalPage } from './pages/CustomerPortalPage.js';
import { SetupWizardPage } from './pages/SetupWizardPage.js';
import { DashboardPage } from './pages/DashboardPage.js';
import { CustomersPage } from './pages/CustomersPage.js';
import { ServicesPage } from './pages/ServicesPage.js';
import { InstallationsPage } from './pages/InstallationsPage.js';
import { InstallationEditorPage } from './pages/InstallationEditorPage.js';
import { MessagesPage } from './pages/MessagesPage.js';
import { MailPage } from './pages/MailPage.js';
import { AutomationPage } from './pages/AutomationPage.js';
import { PublicInstallationPage } from './pages/PublicInstallationPage.js';
import { PublicReceiptPage } from './pages/PublicReceiptPage.js';
import { PublicStaffProfilePage } from './pages/PublicStaffProfilePage.js';
import { PublicDniPortalPage } from './pages/PublicDniPortalPage.js';
import { HrAttendancePage } from './pages/HrAttendancePage.js';
import { SettingsPage } from './pages/SettingsPage.js';
import { MapsPage } from './pages/MapsPage.js';
import { InventoryPage } from './pages/InventoryPage.js';
import { BackpackPage } from './pages/BackpackPage.js';
import { NetworkPage } from './pages/NetworkPage.js';
import { TechnicianAppPage } from './pages/TechnicianAppPage.js';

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
    <Routes>
      <Route path="/actas/:token" element={<PublicInstallationPage />} />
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
  );
}

export function App() {
  return (
    <BrowserRouter basename="/admin">
      <SystemConfigProvider>
        <GlobalToastProvider>
          <ConfirmModalProvider>
            <AuthProvider>
              <AppRoutes />
            </AuthProvider>
          </ConfirmModalProvider>
        </GlobalToastProvider>
      </SystemConfigProvider>
    </BrowserRouter>
  );
}
