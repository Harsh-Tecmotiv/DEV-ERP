import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarEntry, calendarApi } from "@/lib/api";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toDateKey } from "@/lib/calendar";

interface CalendarEntryModalProps {
  entry: CalendarEntry | null;
  open: boolean;
  canSchedule: boolean;
  onClose: () => void;
  onSaved: () => void;
}

const inputClass =
  "h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500";

export function CalendarEntryModal({
  entry,
  open,
  canSchedule,
  onClose,
  onSaved,
}: CalendarEntryModalProps) {
  const [startDate, setStartDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setStartDate(entry?.start ? toDateKey(new Date(entry.start)) : "");
    setDueDate(entry?.due ? toDateKey(new Date(entry.due)) : "");
    setError(null);
  }, [entry]);

  if (!entry) return null;

  const isTask = entry.kind === "TASK";
  const canEdit = canSchedule && isTask;

  const save = async () => {
    const originalStart = entry.start ? toDateKey(new Date(entry.start)) : "";
    const originalDue = entry.due ? toDateKey(new Date(entry.due)) : "";

    // Only send what actually changed: resubmitting an unchanged date would
    // truncate its time-of-day and fire a false deadline notification.
    const payload: { startDate?: string | null; dueDate?: string | null } = {};
    if (startDate !== originalStart) {
      payload.startDate = startDate
        ? new Date(`${startDate}T00:00:00`).toISOString()
        : null;
    }
    if (dueDate !== originalDue) {
      payload.dueDate = dueDate
        ? new Date(`${dueDate}T00:00:00`).toISOString()
        : null;
    }

    const effectiveStart =
      payload.startDate !== undefined ? payload.startDate : entry.start;
    const effectiveDue =
      payload.dueDate !== undefined ? payload.dueDate : entry.due;
    if (
      effectiveStart &&
      effectiveDue &&
      new Date(effectiveStart) > new Date(effectiveDue)
    ) {
      setError("Start date must be before the due date");
      return;
    }

    if (Object.keys(payload).length === 0) {
      onClose();
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await calendarApi.schedule(entry.id, payload);
      onSaved();
      onClose();
    } catch (err: any) {
      setError(err?.message || "Failed to update the schedule");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose}>
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">
              {entry.title}
            </h3>
            <p className="text-xs text-slate-400">
              {entry.taskIdentifier ?? entry.kind.replace("_", " ")}
            </p>
          </div>
          <Badge variant={entry.overdue ? "destructive" : "info"}>
            {entry.kind === "TASK"
              ? entry.status ?? "Task"
              : entry.kind === "PLANNED_WORK"
                ? "Planned work"
                : "Reminder"}
          </Badge>
        </div>

        <dl className="space-y-1 text-sm text-slate-600">
          {entry.assignee ? (
            <div className="flex gap-2">
              <dt className="w-20 text-slate-400">Employee</dt>
              <dd>{entry.assignee.email}</dd>
            </div>
          ) : null}
          {entry.start ? (
            <div className="flex gap-2">
              <dt className="w-20 text-slate-400">Starts</dt>
              <dd>{new Date(entry.start).toLocaleDateString()}</dd>
            </div>
          ) : null}
          {entry.due ? (
            <div className="flex gap-2">
              <dt className="w-20 text-slate-400">Due</dt>
              <dd>{new Date(entry.due).toLocaleDateString()}</dd>
            </div>
          ) : null}
          {entry.completedAt ? (
            <div className="flex gap-2">
              <dt className="w-20 text-slate-400">Completed</dt>
              <dd>{new Date(entry.completedAt).toLocaleDateString()}</dd>
            </div>
          ) : null}
        </dl>

        <Link
          to={entry.href}
          onClick={onClose}
          className="inline-block text-sm font-medium text-primary-600 hover:underline"
        >
          Open details →
        </Link>

        {canEdit ? (
          <div className="space-y-3 border-t border-slate-100 pt-4">
            <p className="text-sm font-medium text-slate-700">Reschedule</p>
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-500">
                  Start date
                </span>
                <input
                  type="date"
                  className={inputClass}
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-500">
                  Due date
                </span>
                <input
                  type="date"
                  className={inputClass}
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                />
              </label>
            </div>
            {error ? <p className="text-sm text-red-600">{error}</p> : null}
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={onClose}>
                Cancel
              </Button>
              <Button size="sm" disabled={saving} onClick={() => void save()}>
                {saving ? "Saving…" : "Save dates"}
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
