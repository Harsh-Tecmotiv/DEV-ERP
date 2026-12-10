import { useEffect, useState } from "react";
import { CalendarEventItem, calendarEventsApi } from "@/lib/api";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CalendarDays, Clock, MapPin, Pencil, Trash2, User } from "lucide-react";

const CATEGORIES = [
  { value: "WORK", label: "Work" },
  { value: "MEETING", label: "Meeting" },
  { value: "DEADLINE", label: "Deadline" },
  { value: "REMINDER", label: "Reminder" },
  { value: "PERSONAL", label: "Personal" },
  { value: "OTHER", label: "Other" },
] as const;

interface CalendarEventModalProps {
  open: boolean;
  role: string;
  initialDate: string; // YYYY-MM-DD
  event: CalendarEventItem | null;
  loadingEvent?: boolean;
  onClose: () => void;
  onSaved: () => void;
}

const inputClass =
  "flex h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary-500";

export function CalendarEventModal({
  open,
  role,
  initialDate,
  event,
  loadingEvent = false,
  onClose,
  onSaved,
}: CalendarEventModalProps) {
  const [mode, setMode] = useState<"create" | "view" | "edit">("create");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [eventDate, setEventDate] = useState(initialDate);
  const [allDay, setAllDay] = useState(true);
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("10:00");
  const [category, setCategory] = useState("WORK");
  const [visibility, setVisibility] = useState("PERSONAL");
  const [location, setLocation] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    setConfirmDelete(false);
    if (event) {
      setMode("view");
      setTitle(event.title);
      setDescription(event.description ?? "");
      setEventDate(event.eventDate);
      setAllDay(event.allDay);
      setStartTime(event.startTime ?? "09:00");
      setEndTime(event.endTime ?? "10:00");
      setCategory(event.category);
      setVisibility(event.visibility);
      setLocation(event.location ?? "");
    } else {
      setMode("create");
      setTitle("");
      setDescription("");
      setEventDate(initialDate);
      setAllDay(true);
      setStartTime("09:00");
      setEndTime("10:00");
      setCategory("WORK");
      setVisibility("PERSONAL");
      setLocation("");
    }
  }, [event, initialDate, open]);

  const visibilityOptions =
    role === "ADMIN"
      ? [
          { value: "PERSONAL", label: "Personal (Only me)" },
          { value: "TEAM", label: "Team" },
          { value: "ORGANIZATION", label: "Organization (Everyone)" },
        ]
      : role === "SUB_ADMIN"
        ? [
            { value: "PERSONAL", label: "Personal (Only me)" },
            { value: "TEAM", label: "Team (My assigned team)" },
          ]
        : [{ value: "PERSONAL", label: "Personal (Only me)" }];

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError("Event title is required");
      return;
    }
    if (!allDay && startTime && endTime && startTime >= endTime) {
      setError("Start time must be before end time");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim() || null,
        eventDate,
        allDay,
        startTime: allDay ? null : startTime || null,
        endTime: allDay ? null : endTime || null,
        category,
        visibility,
        location: location.trim() || null,
      };
      if (mode === "edit" && event) {
        await calendarEventsApi.update(event.id, payload);
      } else {
        await calendarEventsApi.create(payload);
      }
      onSaved();
      onClose();
    } catch (err: any) {
      setError(err?.message || "Failed to save event");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!event) return;
    setSaving(true);
    setError(null);
    try {
      await calendarEventsApi.remove(event.id);
      onSaved();
      onClose();
    } catch (err: any) {
      setError(err?.message || "Failed to delete event");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={() => !saving && onClose()}>
      {loadingEvent ? (
        <div className="py-8 text-center text-sm text-slate-400">
          Loading event details…
        </div>
      ) : mode === "view" && event ? (
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <h3 className="text-lg font-semibold text-slate-900">
                {event.title}
              </h3>
              <div className="flex flex-wrap gap-1.5">
                <Badge variant="info">{event.category}</Badge>
                <Badge variant="outline">{event.visibility}</Badge>
              </div>
            </div>
          </div>

          {event.description ? (
            <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3 text-sm whitespace-pre-wrap text-slate-700">
              {event.description}
            </div>
          ) : (
            <p className="text-sm italic text-slate-400">No description</p>
          )}

          <dl className="space-y-2 text-sm text-slate-600">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-slate-400" />
              <span>{event.eventDate}</span>
            </div>
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-slate-400" />
              <span>
                {event.allDay
                  ? "All day"
                  : `${event.startTime ?? "—"} – ${event.endTime ?? "—"}`}
              </span>
            </div>
            {event.location ? (
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-slate-400" />
                <span>{event.location}</span>
              </div>
            ) : null}
            {event.createdBy ? (
              <div className="flex items-center gap-2">
                <User className="h-4 w-4 text-slate-400" />
                <span>Created by {event.createdBy.email}</span>
              </div>
            ) : null}
          </dl>

          <div className="border-t border-slate-100 pt-2 text-[11px] text-slate-400 space-y-0.5">
            <div>Created: {new Date(event.createdAt).toLocaleString()}</div>
            <div>Last updated: {new Date(event.updatedAt).toLocaleString()}</div>
          </div>

          {error ? (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </p>
          ) : null}

          {confirmDelete ? (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 space-y-2">
              <p className="text-xs font-medium text-red-800">
                Delete this event permanently?
              </p>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={saving}
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={saving}
                  onClick={() => void handleDelete()}
                >
                  {saving ? "Deleting…" : "Confirm delete"}
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <div className="flex gap-2">
                {event.canEdit ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setMode("edit")}
                  >
                    <Pencil className="mr-1.5 h-3.5 w-3.5" /> Edit
                  </Button>
                ) : null}
                {event.canDelete ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="text-red-600 hover:bg-red-50"
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Delete
                  </Button>
                ) : null}
              </div>
              <Button type="button" variant="outline" onClick={onClose}>
                Close
              </Button>
            </div>
          )}
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-4">
          <h3 className="text-lg font-semibold text-slate-900">
            {mode === "edit" ? "Edit Event" : "New Calendar Event"}
          </h3>

          {error ? (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </p>
          ) : null}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Event title
            </label>
            <input
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Team sync, release review, focus block…"
              className={inputClass}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Description
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Agenda, notes, or details"
              className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Date
              </label>
              <input
                type="date"
                required
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className={inputClass}
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={allDay}
              onChange={(e) => setAllDay(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-primary-600"
            />
            All-day event
          </label>

          {!allDay ? (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Start time
                </label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  End time
                </label>
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Visibility
              </label>
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value)}
                className={inputClass}
              >
                {visibilityOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Location (optional)
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Room / Meet link"
                className={inputClass}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => {
                if (mode === "edit" && event) setMode("view");
                else onClose();
              }}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
