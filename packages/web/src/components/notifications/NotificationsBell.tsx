import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, BellOff, CheckCheck, WifiOff, X } from "lucide-react";
import { useNotifications } from "@/contexts/NotificationsContext";
import { NotificationItem } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toaster";

const CATEGORIES = [
  { value: "ALL", label: "All" },
  { value: "TASK", label: "Tasks" },
  { value: "BLOCKER", label: "Blockers" },
  { value: "ANNOUNCEMENT", label: "Announcements" },
];

function timeAgo(value: string) {
  const diff = Date.now() - new Date(value).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return new Date(value).toLocaleDateString();
}

export function NotificationsBell() {
  const {
    notifications,
    unreadCount,
    connected,
    pushState,
    markRead,
    markAllRead,
    enablePush,
    disablePush,
  } = useNotifications();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState("ALL");
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const visible = notifications.filter(
    (n) => category === "ALL" || n.category === category,
  );

  const handleOpen = async (item: NotificationItem) => {
    await markRead(item.id);
    setOpen(false);
    if (item.link) navigate(item.link);
  };

  const handleEnablePush = async () => {
    const result = await enablePush();
    if (result === "enabled") {
      toast({
        title: "Browser notifications enabled",
        description: "You'll be notified even when this tab is closed.",
        type: "success",
      });
    } else if (result === "denied") {
      toast({
        title: "Permission denied",
        description: "Allow notifications in your browser settings to enable push.",
        type: "error",
      });
    } else if (result === "unsupported") {
      toast({
        title: "Push unavailable",
        description: "This browser or server configuration doesn't support push.",
        type: "error",
      });
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="relative p-2 text-ink-soft hover:text-ink"
        aria-label="Notifications"
        aria-expanded={open}
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-5 h-5 px-1 rounded-full bg-danger text-on-accent text-[10px] font-semibold flex items-center justify-center">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-[22rem] sm:w-96 max-w-[calc(100vw-1rem)] z-50 rounded-xl border border-line bg-surface shadow-xl overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-line">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-ink">Notifications</h3>
              {!connected && (
                <span title="Live updates disconnected - polling">
                  <WifiOff className="h-3.5 w-3.5 text-warning" />
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                className="text-xs text-primary hover:underline disabled:text-muted"
                onClick={() => void markAllRead()}
                disabled={unreadCount === 0}
              >
                <CheckCheck className="inline h-3.5 w-3.5 mr-1" />
                Mark all read
              </button>
              <button
                type="button"
                aria-label="Close notifications"
                onClick={() => setOpen(false)}
                className="rounded p-1 text-muted hover:bg-subtle hover:text-ink-soft"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

            <div className="flex gap-1 px-3 py-2 border-b border-line overflow-x-auto">
              {CATEGORIES.map((c) => (
                <button
                  key={c.value}
                  onClick={() => setCategory(c.value)}
                  className={`px-2.5 py-1 rounded-full text-xs whitespace-nowrap ${
                    category === c.value
                      ? "bg-ink text-on-accent"
                      : "bg-subtle text-ink-soft hover:bg-sunken"
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="max-h-80 overflow-y-auto">
              {visible.length === 0 ? (
                <div className="px-4 py-10 text-center text-sm text-muted">
                  No notifications
                </div>
              ) : (
                visible.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => void handleOpen(item)}
                    className={`w-full text-left px-4 py-3 border-b border-line hover:bg-subtle ${
                      item.read ? "" : "bg-info-soft"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-medium text-ink">
                        {item.title}
                      </p>
                      {!item.read && (
                        <span className="mt-1.5 w-2 h-2 rounded-full bg-info shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-muted mt-0.5 line-clamp-2">
                      {item.content}
                    </p>
                    <div className="mt-1 flex items-center gap-2">
                      <span className="text-[10px] text-muted">
                        {timeAgo(item.createdAt)}
                      </span>
                      {item.category !== "SYSTEM" && (
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                          {item.category}
                        </Badge>
                      )}
                    </div>
                  </button>
                ))
              )}
            </div>

            <div className="px-4 py-3 border-t border-line space-y-2">
              {pushState === "subscribed" ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-muted">
                    Browser notifications are on.
                  </span>
                  <Button size="sm" variant="ghost" onClick={() => void disablePush()}>
                    <BellOff className="h-3.5 w-3.5 mr-1" /> Turn off
                  </Button>
                </div>
              ) : pushState === "denied" ? (
                <p className="text-xs text-muted">
                  Browser notifications are blocked. Allow them in your browser
                  settings to receive alerts when this tab is closed.
                </p>
              ) : pushState === "unsupported" ? null : (
                <div className="space-y-1.5">
                  <p className="text-xs text-muted">
                    Get alerts even when this tab is closed.
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full"
                    onClick={() => void handleEnablePush()}
                  >
                    <Bell className="h-3.5 w-3.5 mr-1" /> Enable browser notifications
                  </Button>
                </div>
              )}

              <button
                onClick={() => {
                  setOpen(false);
                  navigate("/notifications");
                }}
                className="w-full text-center text-xs text-primary hover:underline"
              >
                View notification history
              </button>
            </div>
        </div>
      )}
    </div>
  );
}
