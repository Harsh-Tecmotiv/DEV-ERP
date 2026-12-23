import { notificationsApi } from "@/lib/api";

export type PushState =
  | "unsupported"
  | "default"
  | "denied"
  | "granted"
  | "subscribed";

export function pushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding)
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  try {
    return await navigator.serviceWorker.register("/sw.js");
  } catch {
    return null;
  }
}

export async function getPushState(): Promise<PushState> {
  if (!pushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (subscription) return "subscribed";
  } catch {
    return "unsupported";
  }
  return Notification.permission === "granted" ? "granted" : "default";
}

/**
 * Must be called from a user gesture: it asks for permission, subscribes
 * the browser, and stores the subscription on the server.
 */
export async function enablePushNotifications(): Promise<
  "enabled" | "denied" | "unsupported" | "error"
> {
  if (!pushSupported()) return "unsupported";

  const permission = await Notification.requestPermission();
  if (permission !== "granted") return "denied";

  try {
    const registration = await navigator.serviceWorker.ready;
    const { publicKey } = await notificationsApi.pushPublicKey();
    if (!publicKey) return "unsupported";

    const existing = await registration.pushManager.getSubscription();
    const subscription =
      existing ??
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      }));

    const json = subscription.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
      return "error";
    }

    await notificationsApi.subscribePush({
      endpoint: json.endpoint,
      keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
    });

    return "enabled";
  } catch {
    return "error";
  }
}

export async function disablePushNotifications(): Promise<void> {
  if (!pushSupported()) return;
  // getRegistration, not .ready: .ready never resolves without a worker
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;
  try {
    await notificationsApi.unsubscribePush(subscription.endpoint);
  } finally {
    // Must happen even if the server call fails, or this browser keeps receiving
    await subscription.unsubscribe();
  }
}
