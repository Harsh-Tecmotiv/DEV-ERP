import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { Role } from "@erp/shared";
import { authApi, CurrentUser, ApiError, SESSION_EXPIRED_EVENT } from "@/lib/api";
import { disablePushNotifications } from "@/lib/push";

interface AuthContextType {
  user: CurrentUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  forgotPassword: (email: string) => Promise<void>;
  resetPassword: (token: string, newPassword: string) => Promise<void>;
  error: string | null;
  clearError: () => void;
  hasRole: (roles: Role | Role[]) => boolean;
  hasPermission: (permission: string) => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const clearError = useCallback(() => setError(null), []);

  useEffect(() => {
    let mounted = true;
    authApi
      .me()
      .then(({ user: u }) => {
        if (mounted) setUser(u);
      })
      .catch(() => {
        if (mounted) setUser(null);
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const expired = () => {
      setUser(null);
      void disablePushNotifications().catch(() => undefined);
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, expired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, expired);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      setError(null);
      try {
        const { user: u } = await authApi.login(email, password);
        setUser(u);
      } catch (err) {
        if (err instanceof ApiError) {
          setError(err.message);
        } else {
          setError("Login failed");
        }
        throw err;
      }
    },
    [],
  );

  const logout = useCallback(async () => {
    setError(null);
    // While still signed in: the next person on this browser must not get these
    await disablePushNotifications().catch(() => undefined);
    try {
      await authApi.logout();
    } catch {
      // ignore logout errors — clear local state regardless
    }
    setUser(null);
  }, []);

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      setError(null);
      try {
        await authApi.changePassword(currentPassword, newPassword);
        // The server ends every session, so go back to the login page now
        setUser(null);
      } catch (err) {
        if (err instanceof ApiError) {
          setError(err.message);
        } else {
          setError("Password change failed");
        }
        throw err;
      }
    },
    [],
  );

  const forgotPassword = useCallback(async (email: string) => {
    setError(null);
    try {
      await authApi.forgotPassword(email);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Forgot password request failed");
      }
      throw err;
    }
  }, []);

  const resetPassword = useCallback(
    async (token: string, newPassword: string) => {
      setError(null);
      try {
        await authApi.resetPassword(token, newPassword);
      } catch (err) {
        if (err instanceof ApiError) {
          setError(err.message);
        } else {
          setError("Password reset failed");
        }
        throw err;
      }
    },
    [],
  );

  const hasRole = useCallback(
    (roles: Role | Role[]) => {
      if (!user) return false;
      const roleList = Array.isArray(roles) ? roles : [roles];
      return roleList.includes(user.role);
    },
    [user],
  );

  const hasPermission = useCallback(
    (_permission: string) => {
      // Permission checks are enforced on the backend; frontend is UI convenience only.
      // Role-based checks are available via hasRole().
      return !!user;
    },
    [user],
  );

  const isAuthenticated = !!user;

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated,
        login,
        logout,
        changePassword,
        forgotPassword,
        resetPassword,
        error,
        clearError,
        hasRole,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
