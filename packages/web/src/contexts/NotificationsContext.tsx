import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { notificationsApi, NotificationItem } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import {
  disablePushNotifications,
  enablePushNotifications,
  getPushState,
  PushState,
} from "@/lib/push";

type PushResult = "enabled" | "denied" | "unsupported" | "error";

interface NotificationsContextType {
  notifications: NotificationItem[];
  unreadCount: number;
  loading: boolean;
  connected: boolean;
  pushState: PushState;
  refresh: () => Promise<void>;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  enablePush: () => Promise<PushResult>;
  disablePush: () => Promise<void>;
}

const NotificationsContext = createContext<
  NotificationsContextType | undefined
>(undefined);

const POLL_INTERVAL_MS = 30000;

export function NotificationsProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [connected, setConnected] = useState(false);
  const [pushState, setPushState] = useState<PushState>("unsupported");
  const pollRef = useRef<number | undefined>(undefined);

  const refreshUnread = useCallback(async () => {
    try {
      const { count } = await notificationsApi.unreadCount();
      setUnreadCount(count);
    } catch {
      // Offline or expired session: keep the last known count.
    }
  }, []);

  const refresh = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [list, unread] = await Promise.all([
        notificationsApi.list({ limit: 30 }),
        notificationsApi.unreadCount(),
      ]);
      setNotifications(list.notifications);
      setUnreadCount(unread.count);
    } catch {
      // Keep the previous state; the SSE/polling loop will retry.
    } finally {
      setLoading(false);
    }
  }, [user]);

  // Never show one account's notifications to the next
  useEffect(() => {
    if (user) return;
    setNotifications([]);
    setUnreadCount(0);
  }, [user]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    void getPushState().then(setPushState);
  }, []);

  // Realtime stream with reconnect + polling fallback.
  useEffect(() => {
    const cleanupPolling = () => {
      if (pollRef.current) {
        window.clearInterval(pollRef.current);
        pollRef.current = undefined;
      }
    };

    if (!user) return cleanupPolling;

    if (typeof EventSource === "undefined") {
      pollRef.current = window.setInterval(refreshUnread, POLL_INTERVAL_MS);
      return cleanupPolling;
    }

    let source: EventSource | null = null;
    let reconnectTimer: number | undefined;
    let attempts = 0;
    let closed = false;

    const startPolling = () => {
      if (!pollRef.current) {
        // Poll the whole feed, not just the badge: notifications that arrived
        // while offline must appear in the dropdown too.
        pollRef.current = window.setInterval(() => {
          void refresh();
        }, POLL_INTERVAL_MS);
      }
    };

    const handleNotification = (event: MessageEvent) => {
      try {
        const item = JSON.parse(event.data) as NotificationItem;
        setNotifications((prev) =>
          prev.some((n) => n.id === item.id)
            ? prev
            : [item, ...prev].slice(0, 50),
        );
        if (!item.read) setUnreadCount((prev) => prev + 1);
      } catch {
        // Ignore malformed events.
      }
    };

    const handleUnread = (event: MessageEvent) => {
      try {
        const payload = JSON.parse(event.data) as { count: number };
        setUnreadCount(payload.count);
      } catch {
        // Ignore malformed events.
      }
    };

    const connect = () => {
      if (closed) return;
      source = new EventSource(notificationsApi.streamUrl(), {
        withCredentials: true,
      });
      source.addEventListener("notification", handleNotification);
      source.addEventListener("unread", handleUnread);
      source.onopen = () => {
        attempts = 0;
        setConnected(true);
        cleanupPolling();
        // Catch up on anything missed while disconnected.
        void refresh();
      };
      source.onerror = () => {
        setConnected(false);
        source?.close();
        startPolling();
        attempts += 1;
        const delay = Math.min(30000, 1000 * 2 ** Math.min(attempts, 5));
        reconnectTimer = window.setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      closed = true;
      source?.close();
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      cleanupPolling();
      setConnected(false);
    };
  }, [user, refresh, refreshUnread]);

  const markRead = useCallback(
    async (id: string) => {
      const target = notifications.find((n) => n.id === id);
      if (target?.read) return;

      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read: true } : n)),
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));

      try {
        await notificationsApi.markRead(id);
      } catch {
        void refreshUnread();
      }
    },
    [notifications, refreshUnread],
  );

  const markAllRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnreadCount(0);
    try {
      await notificationsApi.markAllRead();
    } catch {
      void refreshUnread();
    }
  }, [refreshUnread]);

  const enablePush = useCallback(async (): Promise<PushResult> => {
    const result = await enablePushNotifications();
    setPushState(await getPushState());
    return result;
  }, []);

  const disablePush = useCallback(async () => {
    try {
      await disablePushNotifications();
    } finally {
      setPushState(await getPushState());
    }
  }, []);

  return (
    <NotificationsContext.Provider
      value={{
        notifications,
        unreadCount,
        loading,
        connected,
        pushState,
        refresh,
        markRead,
        markAllRead,
        enablePush,
        disablePush,
      }}
    >
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationsContext);
  if (!ctx) {
    throw new Error(
      "useNotifications must be used within a NotificationsProvider",
    );
  }
  return ctx;
}
