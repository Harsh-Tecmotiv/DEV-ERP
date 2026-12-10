import { CalendarEntry } from "@/lib/api";
import { formatTime } from "@/lib/calendar";

function eventCategoryClasses(category?: string | null): string {
  switch (category) {
    case "MEETING":
      return "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100";
    case "DEADLINE":
      return "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100";
    case "REMINDER":
      return "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100";
    case "PERSONAL":
      return "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100";
    case "OTHER":
      return "border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200";
    default:
      return "border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100";
  }
}

function entryClasses(entry: CalendarEntry): string {
  if (entry.kind === "EVENT") {
    return eventCategoryClasses(entry.category);
  }
  if (entry.kind === "PLANNED_WORK") {
    return "border-purple-200 bg-purple-50 text-purple-700 hover:bg-purple-100";
  }
  if (entry.kind === "REPORT_REMINDER") {
    return "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100";
  }
  if (entry.overdue) {
    return "border-red-200 bg-red-50 text-red-700 hover:bg-red-100";
  }
  switch (entry.status) {
    case "COMPLETED":
      return "border-green-200 bg-green-50 text-green-700 hover:bg-green-100";
    case "BLOCKED":
      return "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100";
    case "IN_PROGRESS":
      return "border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100";
    default:
      return "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100";
  }
}

interface CalendarEntryPillProps {
  entry: CalendarEntry;
  onClick: (entry: CalendarEntry) => void;
  showTime?: boolean;
}

export function CalendarEntryPill({
  entry,
  onClick,
  showTime = false,
}: CalendarEntryPillProps) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick(entry);
      }}
      title={entry.title}
      className={`w-full truncate rounded border px-1.5 py-0.5 text-left text-xs font-medium transition-colors ${entryClasses(entry)}`}
    >
      {entry.kind === "EVENT" && !entry.allDay && entry.startTime ? (
        <span className="mr-1 opacity-75">{entry.startTime}</span>
      ) : showTime && entry.due ? (
        <span className="mr-1 opacity-70">{formatTime(entry.due)}</span>
      ) : null}
      {entry.title}
    </button>
  );
}

export function EntryKindBadge({ entry }: { entry: CalendarEntry }) {
  const label =
    entry.kind === "EVENT"
      ? entry.category || "Event"
      : entry.kind === "TASK"
        ? entry.taskIdentifier || "Task"
        : entry.kind === "PLANNED_WORK"
          ? "Planned"
          : "Reminder";
  return (
    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
      {label}
    </span>
  );
}
