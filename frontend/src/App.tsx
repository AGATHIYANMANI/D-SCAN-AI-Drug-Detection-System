import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { ToastProvider } from "@/context/ToastContext";
import { DashboardLayout } from "@/layouts/DashboardLayout";
import { LoginPage } from "@/pages/LoginPage";
import { OverviewDashboard } from "@/pages/OverviewDashboard";
import { RegisterSamplePage } from "@/pages/RegisterSamplePage";
import { TestRecordsPage } from "@/pages/TestRecordsPage";
import { TestDetailPage } from "@/pages/TestDetailPage";
import { SensorMonitoringPage } from "@/pages/SensorMonitoringPage";
import { AIAnalysisPage } from "@/pages/AIAnalysisPage";
import { EvidenceManagementPage } from "@/pages/EvidenceManagementPage";
import { LabConfirmationPage } from "@/pages/LabConfirmationPage";
import { ReportsAnalyticsPage } from "@/pages/ReportsAnalyticsPage";
import { DeviceManagementPage } from "@/pages/DeviceManagementPage";
import { UserManagementPage } from "@/pages/UserManagementPage";
import { AuditLogsPage } from "@/pages/AuditLogsPage";
import { SettingsPage } from "@/pages/SettingsPage";

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B1120] flex items-center justify-center text-sm text-[#94A3B8]">
        Verifying session...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
};

export const App: React.FC = () => {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <DashboardLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<OverviewDashboard />} />
              <Route path="register-sample" element={<RegisterSamplePage />} />
              <Route path="tests" element={<TestRecordsPage />} />
              <Route path="tests/:id" element={<TestDetailPage />} />
              <Route path="sensor-monitoring" element={<SensorMonitoringPage />} />
              <Route path="ai-analysis" element={<AIAnalysisPage />} />
              <Route path="evidence" element={<EvidenceManagementPage />} />
              <Route path="lab-confirmation" element={<LabConfirmationPage />} />
              <Route path="reports" element={<ReportsAnalyticsPage />} />
              <Route path="devices" element={<DeviceManagementPage />} />
              <Route path="users" element={<UserManagementPage />} />
              <Route path="audit-logs" element={<AuditLogsPage />} />
              <Route path="settings" element={<SettingsPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
};

export default App;
