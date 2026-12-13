import { Routes, Route } from "react-router-dom";
import { ProtectedRoute, RoleGuard } from "@/components/RouteGuards";
import MainLayout from "@/components/layout/MainLayout";
import LoginPage from "@/pages/LoginPage";
import ForgotPasswordPage from "@/pages/ForgotPasswordPage";
import ResetPasswordPage from "@/pages/ResetPasswordPage";
import DashboardPage from "@/pages/DashboardPage";
import UserManagementPage from "@/pages/UserManagementPage";
import SettingsPage from "@/pages/SettingsPage";
import NotFoundPage from "@/pages/NotFoundPage";
import DailyReportPage from "@/pages/DailyReportPage";
import DailyReportsManagerPage from "@/pages/DailyReportsManagerPage";
import ReportsHistoryPage from "@/pages/ReportsHistoryPage";
import NotificationsPage from "@/pages/NotificationsPage";
import TasksPage from "@/pages/TasksPage";
import TaskDetailsPage from "@/pages/TaskDetailsPage";
import ProjectsPage from "@/pages/ProjectsPage";
import ProjectDetailsPage from "@/pages/ProjectDetailsPage";
import WorkloadPage from "@/pages/WorkloadPage";
import CalendarPage from "@/pages/CalendarPage";
import ReportsPage from "@/pages/ReportsPage";
import TeamPage from "@/pages/TeamPage";
import AnnouncementsPage from "@/pages/AnnouncementsPage";
import AuditLogsPage from "@/pages/AuditLogsPage";
import { Role } from "@erp/shared";

function App() {
  return (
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
          <Route path="daily-report" element={<DailyReportPage />} />
          <Route
            path="daily-reports/manager"
            element={
              <RoleGuard roles={[Role.ADMIN, Role.SUB_ADMIN]}>
                <DailyReportsManagerPage />
              </RoleGuard>
            }
          />
          <Route
            path="reports/history"
            element={
              <RoleGuard roles={[Role.ADMIN, Role.SUB_ADMIN]}>
                <ReportsHistoryPage />
              </RoleGuard>
            }
          />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
    </Routes>
  );
}

export default App;
