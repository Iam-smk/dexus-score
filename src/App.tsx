import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { AuthProvider } from '@/context/AuthContext';
import { useAuth } from '@/context/auth-context';
import { AdminLayout } from '@/layouts/AdminLayout';
import { JudgeLayout } from '@/layouts/JudgeLayout';
import { PublicLayout } from '@/layouts/PublicLayout';
import { AdminApiPage } from '@/pages/admin/AdminApiPage';
import { AdminDashboardPage } from '@/pages/admin/AdminDashboardPage';
import { AdminEventsPage } from '@/pages/admin/AdminEventsPage';
import { AdminJudgesPage } from '@/pages/admin/AdminJudgesPage';
import { AdminResultsPage } from '@/pages/admin/AdminResultsPage';
import { AdminScoresheetBuilderPage } from '@/pages/admin/AdminScoresheetBuilderPage';
import { AdminSettingsPage } from '@/pages/admin/AdminSettingsPage';
import { AdminTeamsPage } from '@/pages/admin/AdminTeamsPage';
import { LoginPage } from '@/pages/auth/LoginPage';
import { PendingApprovalPage } from '@/pages/auth/PendingApprovalPage';
import { RegisterPage } from '@/pages/auth/RegisterPage';
import { JudgeDashboardPage } from '@/pages/judge/JudgeDashboardPage';
import { JudgeScoresheetPage } from '@/pages/judge/JudgeScoresheetPage';
import { FirebaseSetupPage } from '@/pages/public/FirebaseSetupPage';
import { PublicApiDocsPage } from '@/pages/public/PublicApiDocsPage';
import { PublicResultsPage } from '@/pages/public/PublicResultsPage';
import { ProtectedRoute } from '@/routes/ProtectedRoute';

function RootRedirect() {
  const { firebaseReady, profile, loading } = useAuth();
  if (!firebaseReady) return <Navigate to="/setup" replace />;
  if (loading) return null;
  if (!profile) return <Navigate to="/results" replace />;
  if (profile.role === 'admin') return <Navigate to="/admin" replace />;
  if (profile.role === 'judge') return <Navigate to="/judge" replace />;
  return <Navigate to="/pending" replace />;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<RootRedirect />} />
          <Route path="/setup" element={<FirebaseSetupPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />

          {/* Public Results & API Docs */}
          <Route element={<PublicLayout />}>
            <Route path="/results" element={<PublicResultsPage />} />
            <Route path="/results/:eventId" element={<PublicResultsPage />} />
            <Route path="/api-docs" element={<PublicApiDocsPage />} />
          </Route>

          {/* Pending User */}
          <Route element={<ProtectedRoute allowedRoles={['pending']} />}>
            <Route path="/pending" element={<PendingApprovalPage />} />
          </Route>

          {/* Admin Console */}
          <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<AdminDashboardPage />} />
              <Route path="events" element={<AdminEventsPage />} />
              <Route path="scoresheet/new" element={<AdminScoresheetBuilderPage />} />
              <Route path="events/:eventId/edit" element={<AdminScoresheetBuilderPage />} />
              <Route path="teams" element={<AdminTeamsPage />} />
              <Route path="teams/:eventId" element={<AdminTeamsPage />} />
              <Route path="judges" element={<AdminJudgesPage />} />
              <Route path="results" element={<AdminResultsPage />} />
              <Route path="results/:eventId" element={<AdminResultsPage />} />
              <Route path="api" element={<AdminApiPage />} />
              <Route path="settings" element={<AdminSettingsPage />} />
            </Route>
          </Route>

          {/* Judge Portal */}
          <Route element={<ProtectedRoute allowedRoles={['judge']} />}>
            <Route path="/judge" element={<JudgeLayout />}>
              <Route index element={<JudgeDashboardPage />} />
              <Route path="events/:eventId/scoresheet" element={<JudgeScoresheetPage />} />
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
      <Toaster richColors position="top-right" />
    </AuthProvider>
  );
}

export default App;
