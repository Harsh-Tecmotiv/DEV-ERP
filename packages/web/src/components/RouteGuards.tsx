import { Navigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";

interface ProtectedRouteProps {
  children: React.ReactNode;
}

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { isLoading, isAuthenticated } = useAuth();

  if (isLoading) return null;
  if (!isAuthenticated) return <Navigate to="/login" replace />;

  return <>{children}</>;
}

export function RoleGuard({ children, roles }: { roles: string[]; children: React.ReactNode }) {
  const { user, hasRole } = useAuth();

  if (!user) return null;
  if (!hasRole(roles as any)) return null;

  return <>{children}</>;
}
