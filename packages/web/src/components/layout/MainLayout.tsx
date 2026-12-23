import { Suspense, useState } from "react";
import { Link, Navigate, Outlet, useLocation } from "react-router-dom";
import {
  CheckSquare,
  CalendarDays,
  FolderKanban,
  LayoutDashboard,
  Menu,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Sidebar } from "./Sidebar";
import { TopNav } from "./TopNav";
import { useAuth } from "@/contexts/AuthContext";

function getMobileNav(role?: string) {
  if (role === "ADMIN") {
    return [
      { to: "/dashboard", label: "Home", icon: LayoutDashboard },
      { to: "/projects", label: "Projects", icon: FolderKanban },
      { to: "/tasks", label: "Tasks", icon: CheckSquare },
      { to: "/users", label: "People", icon: Users },
    ];
  }
  if (role === "SUB_ADMIN") {
    return [
      { to: "/dashboard", label: "Home", icon: LayoutDashboard },
      { to: "/projects", label: "Projects", icon: FolderKanban },
      { to: "/tasks", label: "Tasks", icon: CheckSquare },
      { to: "/team", label: "Team", icon: ShieldCheck },
    ];
  }
  return [
    { to: "/dashboard", label: "Home", icon: LayoutDashboard },
    { to: "/projects", label: "Projects", icon: FolderKanban },
    { to: "/tasks", label: "Tasks", icon: CheckSquare },
    { to: "/calendar", label: "Calendar", icon: CalendarDays },
  ];
}

export default function MainLayout() {
  const { user, isLoading, isAuthenticated } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();
  const mobileNav = getMobileNav(user?.role);

  if (isLoading) {
    return (
      <div className="grid min-h-screen place-items-center bg-paper">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-line border-t-primary-600" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="min-h-screen bg-paper">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="md:pl-64">
        <TopNav onMenuClick={() => setSidebarOpen(true)} />
        <main className="mx-auto max-w-[1200px] px-3 py-4 pb-24 sm:px-6 sm:py-6 md:pb-8 lg:px-8 lg:py-8">
          {/* Keeps the menus on screen while a page's code is loading */}
          <Suspense fallback={<p className="text-sm text-slate-500">Loading…</p>}>
            <Outlet />
          </Suspense>
        </main>
      </div>

      {/* Mobile bottom navigation bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around border-t border-line bg-white/95 px-2 backdrop-blur-md md:hidden"
      >
        {mobileNav.map((item) => {
          const Icon = item.icon;
          const active =
            location.pathname === item.to ||
            (item.to === "/dashboard" && location.pathname === "/") ||
            (item.to !== "/dashboard" && location.pathname.startsWith(item.to));
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`flex flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium transition-colors ${
                active ? "text-primary-600" : "text-ink-400 hover:text-ink"
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setSidebarOpen(true)}
          className="flex flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium text-ink-400 hover:text-ink"
        >
          <Menu className="h-5 w-5" />
          <span>More</span>
        </button>
      </nav>
    </div>
  );
}
