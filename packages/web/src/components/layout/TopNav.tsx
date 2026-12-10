import { LogOut, Menu } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { NotificationsBell } from "@/components/notifications/NotificationsBell";

interface TopNavProps {
  onMenuClick?: () => void;
}

export function TopNav({ onMenuClick }: TopNavProps) {
  const { user, logout } = useAuth();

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

      <div className="flex items-center gap-1">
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
