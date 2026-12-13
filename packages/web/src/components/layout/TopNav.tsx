import { Link, useLocation } from "react-router-dom";
import { CalendarDays, CheckSquare, FileText, LogOut, Menu, Moon, Sun } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/contexts/ThemeContext";
import { NotificationsBell } from "@/components/notifications/NotificationsBell";

interface TopNavProps {
  onMenuClick?: () => void;
}

export function TopNav({ onMenuClick }: TopNavProps) {
  const { user, logout } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const location = useLocation();

  const quickLinks = [
    { to: "/tasks", label: "Tasks", icon: CheckSquare },
    { to: "/calendar", label: "Calendar", icon: CalendarDays },
    { to: "/daily-report", label: "Daily Report", icon: FileText },
  ];

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-paper/85 px-4 backdrop-blur-md md:px-8">
      <div className="flex items-center gap-3">
        <button
          onClick={onMenuClick}
          className="rounded-md p-2 text-ink-500 hover:bg-ink/5 hover:text-ink md:hidden"
          aria-label="Open menu"
        >
          <Menu className="h-5 w-5" />
        </button>
        <span className="font-display text-sm font-semibold tracking-tight text-ink md:hidden">
          ERP Personnel
        </span>
        <p className="hidden text-[13px] text-ink-400 md:block">
          Workforce operations
        </p>
      </div>

      <div className="flex items-center gap-1.5">
        <nav className="mr-2 hidden items-center gap-1 lg:flex">
          {quickLinks.map((item) => {
            const Icon = item.icon;
            const active = location.pathname.startsWith(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "bg-primary-50 text-primary-700"
                    : "text-ink-500 hover:bg-ink/5 hover:text-ink"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </Link>
            );
          })}
        </nav>
        <button
          type="button"
          onClick={toggleTheme}
          className="rounded-md p-2 text-ink-500 hover:bg-ink/5 hover:text-ink"
          aria-label={resolvedTheme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          title={resolvedTheme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
        >
          {resolvedTheme === "dark" ? (
            <Sun className="h-4 w-4 text-amber-400" />
          ) : (
            <Moon className="h-4 w-4" />
          )}
        </button>
        <NotificationsBell />
        <span className="mx-1 hidden h-5 w-px bg-line md:block" />
        <div className="hidden items-center gap-2.5 md:flex">
          <div className="grid h-8 w-8 place-items-center rounded-full bg-ink text-[11px] font-semibold text-white">
            {user?.email.charAt(0).toUpperCase()}
          </div>
          <div className="leading-tight">
            <p className="text-[13px] font-medium text-ink">{user?.email}</p>
            <p className="font-mono text-[10px] text-ink-400">{user?.role}</p>
          </div>
        </div>
        <button
          onClick={logout}
          className="hidden rounded-md p-2 text-ink-400 hover:bg-ink/5 hover:text-ink md:block"
          aria-label="Sign out"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}
