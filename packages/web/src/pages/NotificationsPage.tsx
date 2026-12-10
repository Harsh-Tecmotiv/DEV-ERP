import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { notificationsApi, NotificationItem } from "@/lib/api";
import { useNotifications } from "@/contexts/NotificationsContext";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Bell,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
} from "lucide-react";

const PAGE_SIZE = 20;

const CATEGORIES = [
  { value: "", label: "All categories" },
  { value: "TASK", label: "Tasks" },
  { value: "REPORT", label: "Reports" },
  { value: "BLOCKER", label: "Blockers" },
  { value: "ANNOUNCEMENT", label: "Announcements" },
  { value: "ACCOUNT", label: "Account" },
  { value: "SYSTEM", label: "System" },
];

export default function NotificationsPage() {
  const navigate = useNavigate();
  const { markAllRead } = useNotifications();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [category, setCategory] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await notificationsApi.list({
        page,
        limit: PAGE_SIZE,
        category: category || undefined,
      });
      setItems(res.notifications);
      setTotal(res.total);
    } catch (err: any) {
      setError(err?.message || "Failed to load notifications");
    } finally {
      setLoading(false);
    }
  }, [page, category]);

  useEffect(() => {
    void load();
  }, [load]);

  const openItem = async (item: NotificationItem) => {
    if (!item.read) {
      try {
        await notificationsApi.markRead(item.id);
        setItems((prev) =>
          prev.map((n) => (n.id === item.id ? { ...n, read: true } : n)),
        );
      } catch {
        // Navigation still works if marking read fails.
      }
    }
    if (item.link) navigate(item.link);
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Notifications</h1>
          <p className="text-slate-500">
            Everything sent to you, including while you were offline.
          </p>
        </div>
        <Button
          variant="outline"
          onClick={async () => {
            await markAllRead();
            await load();
          }}
        >
          <CheckCheck className="h-4 w-4" /> Mark all read
        </Button>
      </div>

      <Card>
        <CardHeader className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <CardTitle>Notification History</CardTitle>
            <CardDescription>{total} notification(s)</CardDescription>
          </div>
          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
            className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
          >
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="py-10 text-center text-sm text-slate-400">
              Loading notifications…
            </div>
          ) : error ? (
            <div className="py-10 text-center">
              <AlertCircle className="h-8 w-8 text-red-500 mx-auto mb-2" />
              <p className="text-sm text-slate-500">{error}</p>
            </div>
          ) : items.length === 0 ? (
            <div className="py-12 text-center">
              <Bell className="h-10 w-10 text-slate-300 mx-auto mb-3" />
              <p className="text-sm text-slate-400">No notifications yet</p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    onClick={() => void openItem(item)}
                    className={`w-full text-left px-2 py-4 flex items-start gap-3 hover:bg-slate-50 ${
                      item.read ? "" : "bg-blue-50/50"
                    }`}
                  >
                    <span
                      className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                        item.read ? "bg-slate-200" : "bg-blue-500"
                      }`}
                    />
                    <span className="flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-slate-900">
                          {item.title}
                        </span>
                        <Badge variant="outline" className="text-[10px]">
                          {item.category}
                        </Badge>
                      </span>
                      <span className="block text-sm text-slate-500 mt-0.5">
                        {item.content}
                      </span>
                      <span className="block text-[11px] text-slate-400 mt-1">
                        {new Date(item.createdAt).toLocaleString()}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="flex items-center justify-between mt-4">
            <p className="text-xs text-slate-500">
              Page {page} of {totalPages}
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-4 w-4" /> Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages || loading}
                onClick={() => setPage((p) => p + 1)}
              >
                Next <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
