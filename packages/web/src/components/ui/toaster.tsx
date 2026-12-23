import * as React from "react";
import { CheckCircle, AlertCircle, AlertTriangle, Info, X as XIcon } from "lucide-react";

export interface ToastProps {
  title: string;
  description?: string;
  type: "success" | "error" | "warning" | "info";
  duration?: number;
}

const typeStyles: Record<ToastProps["type"], string> = {
  success: "bg-success-soft border-success/30 text-success",
  error: "bg-danger-soft border-danger/30 text-danger",
  warning: "bg-warning-soft border-warning/30 text-warning",
  info: "bg-info-soft border-info/30 text-info",
};

const iconMap: Record<ToastProps["type"], React.ElementType> = {
  success: CheckCircle,
  error: AlertCircle,
  warning: AlertTriangle,
  info: Info,
};

export function ToastItem({ title, description, type, duration = 5000 }: ToastProps) {
  const [visible, setVisible] = React.useState(true);

  React.useEffect(() => {
    const t = setTimeout(() => setVisible(false), duration);
    return () => clearTimeout(t);
  }, [duration]);

  if (!visible) return null;

  const Icon = iconMap[type];

  return (
    <div
      className={`flex items-start gap-3 p-4 rounded-xl border ${typeStyles[type]} animate-in fade-in slide-in-from-right-2 duration-300`}
    >
      <Icon className="h-5 w-5 shrink-0" />
      <div className="flex-1">
        <h3 className="font-semibold">{title}</h3>
        {description && <p className="text-sm opacity-80">{description}</p>}
      </div>
      <button
        onClick={() => setVisible(false)}
        className="ml-2 p-1 hover:bg-current/10 rounded"
      >
        <XIcon className="h-4 w-4" />
      </button>
    </div>
  );
}

let container: HTMLDivElement | null = null;

export function toast(toast: Omit<ToastProps, "duration"> & { duration?: number }) {
  if (!container) {
    container = document.createElement("div");
    container.className = "fixed top-4 right-4 z-50 flex flex-col gap-2 pointer-events-none";
    document.body.appendChild(container);
  }

  const id = Math.random().toString(36).slice(2);
  const el = document.createElement("div");
  el.id = `toast-${id}`;
  container.appendChild(el);

  const { createRoot } = require("react-dom/client");
  const root = createRoot(el);
  root.render(
    <React.StrictMode>
      <ToastItem {...toast} />
    </React.StrictMode>,
  );

  setTimeout(() => {
    root.unmount();
    el.remove();
  }, toast.duration ?? 5000);
}

export function Toaster() {
  return null;
}
