import { useState } from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";

/** True for the server's refusal to complete a task that has open subtasks. */
export const needsSubtaskOverride = (err: any) =>
  /subtask\(s\) remain incomplete/.test(err?.message ?? "");

/** Managers may complete a task anyway, but have to say why. */
export function CompleteOverrideModal({
  message,
  onConfirm,
  onClose,
}: {
  /** The server's refusal; null keeps the dialog closed. */
  message: string | null;
  onConfirm: (reason: string) => Promise<void>;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onConfirm(reason.trim());
      setReason("");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={message !== null} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900">Complete anyway?</h2>
        <p className="text-sm text-slate-600">{message}</p>
        <label className="block text-xs font-medium text-slate-700">
          Reason for completing it now
          <textarea
            required
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 text-sm"
          />
        </label>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving || !reason.trim()}>
            Complete task
          </Button>
        </div>
      </form>
    </Modal>
  );
}
