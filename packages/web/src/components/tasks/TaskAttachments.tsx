import { useState } from "react";
import { MAX_ATTACHMENT_BYTES } from "@erp/shared";
import { tasksApi } from "@/lib/api";
import { Button } from "@/components/ui/button";

interface Attachment {
  id: string;
  fileName: string;
  fileSize: number;
  uploadedById: string;
  uploadedBy?: { email: string };
}

const size = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

export function TaskAttachments({
  taskId,
  attachments,
  canUpload,
  userId,
  isAdmin,
  onChanged,
}: {
  taskId: string;
  attachments: Attachment[];
  canUpload: boolean;
  userId?: string;
  isAdmin: boolean;
  onChanged: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<unknown>, failure: string) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await onChanged();
    } catch (err: any) {
      setError(err?.message || failure);
    } finally {
      setBusy(false);
    }
  };

  const upload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow choosing the same file again
    if (!file) return;
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setError("Files can be at most 5 MB");
      return;
    }
    void run(() => tasksApi.uploadAttachment(taskId, file), "Upload failed");
  };

  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-slate-400">Attachments</p>
      {attachments.length === 0 ? (
        <p className="mt-1 text-sm text-slate-400">No files yet</p>
      ) : (
        <ul className="mt-1 space-y-1">
          {attachments.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-x-2 text-sm">
              <a
                href={tasksApi.attachmentUrl(a.id)}
                download={a.fileName}
                className="break-all font-medium text-primary-600 hover:underline"
              >
                {a.fileName}
              </a>
              <span className="text-xs text-slate-400">
                {size(a.fileSize)} · {a.uploadedBy?.email}
              </span>
              {isAdmin || a.uploadedById === userId ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm(`Delete ${a.fileName}?`)) {
                      void run(() => tasksApi.removeAttachment(a.id), "Delete failed");
                    }
                  }}
                >
                  Delete
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {canUpload ? (
        <label className="mt-2 block text-xs text-slate-500">
          {busy ? "Working…" : "Add a file (up to 5 MB)"}
          <input type="file" disabled={busy} onChange={upload} className="mt-1 block w-full text-sm" />
        </label>
      ) : null}
      {error ? <p className="mt-1 text-xs text-red-600">{error}</p> : null}
    </div>
  );
}
