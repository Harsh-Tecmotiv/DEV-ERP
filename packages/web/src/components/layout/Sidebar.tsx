import { Link, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useNotifications } from "@/contexts/NotificationsContext";
import {
  X,
  LogOut,
  User,
  ShieldCheck,
  Building2,
  BarChart3,
  Calendar,
  FileText,
  ClipboardList,
  History,
  Bell,
  Megaphone,
  ScrollText,
  Settings,
  FolderKanban,
  Gauge,
} from "lucide-react";

interface NavItem {
  label: string;
  href: string;
  icon: React.ElementType;
  roles: ("ADMIN" | "SUB_ADMIN" | "EMPLOYEE")[];
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: "Workspace",
    items: [
      { label: "Dashboard", href: "/dashboard", icon: Building2, roles: ["ADMIN", "SUB_ADMIN", "EMPLOYEE"] },
      { label: "Projects", href: "/projects", icon: FolderKanban, roles: ["ADMIN", "SUB_ADMIN", "EMPLOYEE"] },
      { label: "Tasks", href: "/tasks", icon: BarChart3, roles: ["ADMIN", "SUB_ADMIN", "EMPLOYEE"] },
      { label: "Workload", href: "/workload", icon: Gauge, roles: ["ADMIN", "SUB_ADMIN"] },
      { label: "Calendar", href: "/calendar", icon: Calendar, roles: ["ADMIN", "SUB_ADMIN", "EMPLOYEE"] },
      { label: "Daily Report", href: "/daily-report", icon: FileText, roles: ["EMPLOYEE"] },
      { label: "Team Reports", href: "/daily-reports/manager", icon: ClipboardList, roles: ["ADMIN", "SUB_ADMIN"] },
      { label: "Reporting History", href: "/reports/history", icon: History, roles: ["ADMIN", "SUB_ADMIN"] },
      { label: "Reports", href: "/reports", icon: BarChart3, roles: ["ADMIN", "SUB_ADMIN", "EMPLOYEE"] },
      { label: "Notifications", href: "/notifications", icon: Bell, roles: ["ADMIN", "SUB_ADMIN", "EMPLOYEE"] },
      { label: "Announcements", href: "/announcements", icon: Megaphone, roles: ["ADMIN", "SUB_ADMIN", "EMPLOYEE"] },
    ],
  },
  {
    label: "People",
    items: [
      { label: "Team", href: "/team", icon: ShieldCheck, roles: ["SUB_ADMIN"] },
      { label: "Users", href: "/users", icon: User, roles: ["ADMIN"] },
    ],
  },
  {
    label: "Administration",
    items: [
      { label: "Audit Logs", href: "/audit-logs", icon: ScrollText, roles: ["ADMIN"] },
      { label: "Settings", href: "/settings", icon: Settings, roles: ["ADMIN", "SUB_ADMIN", "EMPLOYEE"] },
    ],
  },
];

interface SidebarProps {
  open?: boolean;
  onClose?: () => void;
}

export function Sidebar({ open = false, onClose }: SidebarProps) {
  const { user, logout } = useAuth();
  const { unreadCount } = useNotifications();
  const location = useLocation();

  const groups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) =>
      user ? item.roles.includes(user.role as any) : false,
    ),
  })).filter((group) => group.items.length > 0);

  const isActive = (href: string) =>
    location.pathname === href ||
    (href === "/tasks" && location.pathname.startsWith("/tasks/"));

  return (
    <>
      {open ? (
        <div
          className="fixed inset-0 z-40 bg-ink/50 backdrop-blur-sm md:hidden"
          onClick={onClose}
        />
      ) : null}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-ink text-white/80 transition-transform duration-300 md:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="rail-grid flex h-16 items-center justify-between border-b border-white/10 px-5">
          <Link
            to="/dashboard"
            onClick={onClose}
            className="flex items-center gap-2.5"
          >
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary-600 font-display text-sm font-bold text-white">
              E
            </span>
            <span className="font-display text-[15px] font-semibold tracking-tight text-white">
              ERP Personnel
            </span>
          </Link>
          <button
            onClick={onClose}
            aria-label="Close menu"
            className="p-1.5 text-white/50 hover:text-white md:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5">
          {groups.map((group) => (
            <div key={group.label}>
              <p className="px-3 pb-2 font-mono text-[10px] tracking-tight text-white/30">
                {group.label}
              </p>
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const active = isActive(item.href);
                  const Icon = item.icon;
                  return (
                    <li key={item.href}>
                      <Link
                        to={item.href}
                        onClick={onClose}
                        className={`group relative flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors ${
                          active
                            ? "bg-white/[0.08] text-white"
                            : "text-white/55 hover:bg-white/[0.04] hover:text-white/90"
                        }`}
                      >
                        {active ? (
                          <span className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-full bg-primary-400" />
                        ) : null}
                        <Icon
                          className={`h-4 w-4 ${
                            active
                              ? "text-primary-300"
                              : "text-white/40 group-hover:text-white/70"
                          }`}
                        />
                        <span className="flex-1">{item.label}</span>
                        {item.href === "/notifications" && unreadCount > 0 ? (
                          <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">
                            {unreadCount > 99 ? "99+" : unreadCount}
                          </span>
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="border-t border-white/10 p-3">
          <div className="flex items-center gap-3 rounded-lg px-2 py-2">
            <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/10 font-display text-xs font-semibold text-white">
              {user?.email.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium text-white">
                {user?.email}
              </p>
              <p className="font-mono text-[10px] text-white/40">{user?.role}</p>
            </div>
            <button
              onClick={logout}
              aria-label="Sign out"
              className="rounded-md p-1.5 text-white/40 hover:bg-white/10 hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
