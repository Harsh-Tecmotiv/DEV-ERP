import { Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";

export default function ProtectedRoute() {
  const { isLoading, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  if (isLoading) return null;
  if (!isAuthenticated) {
    navigate("/login");
    return null;
  }

  return <Outlet />;
}

export function RoleGuard({ children, roles }: { roles: string[]; children: React.ReactNode }) {
  const { user, hasRole } = useAuth();

  if (!user) return null;
  if (!hasRole(roles as any)) return null;

  return <>{children}</>;
}
