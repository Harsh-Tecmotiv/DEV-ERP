import { lazy, Suspense } from "react";
import { Routes, Route } from "react-router-dom";
import { ProtectedRoute, RoleGuard } from "@/components/RouteGuards";
import MainLayout from "@/components/layout/MainLayout";
import LoginPage from "@/pages/LoginPage";
import { Role } from "@erp/shared";

// Everything past the login screen loads when it is first opened
const ForgotPasswordPage = lazy(() => import("@/pages/ForgotPasswordPage"));
const ResetPasswordPage = lazy(() => import("@/pages/ResetPasswordPage"));
const DashboardPage = lazy(() => import("@/pages/DashboardPage"));
const UserManagementPage = lazy(() => import("@/pages/UserManagementPage"));
const SettingsPage = lazy(() => import("@/pages/SettingsPage"));
const NotFoundPage = lazy(() => import("@/pages/NotFoundPage"));
const NotificationsPage = lazy(() => import("@/pages/NotificationsPage"));
const TasksPage = lazy(() => import("@/pages/TasksPage"));
const TaskDetailsPage = lazy(() => import("@/pages/TaskDetailsPage"));
const ProjectsPage = lazy(() => import("@/pages/ProjectsPage"));
const ProjectDetailsPage = lazy(() => import("@/pages/ProjectDetailsPage"));
const WorkloadPage = lazy(() => import("@/pages/WorkloadPage"));
const CalendarPage = lazy(() => import("@/pages/CalendarPage"));
const ReportsPage = lazy(() => import("@/pages/ReportsPage"));
const TeamPage = lazy(() => import("@/pages/TeamPage"));
const AnnouncementsPage = lazy(() => import("@/pages/AnnouncementsPage"));
const AuditLogsPage = lazy(() => import("@/pages/AuditLogsPage"));

function App() {
  return (
    <Suspense fallback={<p className="p-8 text-center text-sm text-slate-500">Loading…</p>}>
    <Routes>
        {/* Public routes */}
        <Route path="/login" element={<LoginPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />

        {/* Protected routes */}
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <MainLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route
            path="users"
            element={
              <RoleGuard roles={[Role.ADMIN]}>
                <UserManagementPage />
              </RoleGuard>
            }
          />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="projects" element={<ProjectsPage />} />
          <Route path="projects/:id" element={<ProjectDetailsPage />} />
          <Route
            path="workload"
            element={
              <RoleGuard roles={[Role.ADMIN, Role.SUB_ADMIN]}>
                <WorkloadPage />
              </RoleGuard>
            }
          />
          <Route path="tasks" element={<TasksPage />} />
          <Route path="tasks/:id" element={<TaskDetailsPage />} />
          <Route path="calendar" element={<CalendarPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route
            path="team"
            element={
              <RoleGuard roles={[Role.ADMIN, Role.SUB_ADMIN]}>
                <TeamPage />
              </RoleGuard>
            }
          />
          <Route path="announcements" element={<AnnouncementsPage />} />
          <Route
            path="audit-logs"
            element={
              <RoleGuard roles={[Role.ADMIN]}>
                <AuditLogsPage />
              </RoleGuard>
            }
          />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
    </Routes>
    </Suspense>
  );
}

export default App;
