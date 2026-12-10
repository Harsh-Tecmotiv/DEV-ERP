import { useAuth } from "@/contexts/AuthContext";
import AdminDashboard from "@/components/dashboard/AdminDashboard";
import SubAdminDashboard from "@/components/dashboard/SubAdminDashboard";
import EmployeeDashboard from "@/components/dashboard/EmployeeDashboard";
import { Role } from "@erp/shared";

export default function DashboardPage() {
  const { hasRole } = useAuth();

  if (hasRole(Role.ADMIN)) {
    return <AdminDashboard />;
  }
  if (hasRole(Role.SUB_ADMIN)) {
    return <SubAdminDashboard />;
  }
  return <EmployeeDashboard />;
}
