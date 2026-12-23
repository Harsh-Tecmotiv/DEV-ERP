import { CalendarEntry } from "@/lib/api";
import { formatTime } from "@/lib/calendar";

function eventCategoryClasses(category?: string | null): string {
  switch (category) {
    case "MEETING":
      return "border-info/30 bg-info-soft text-info hover:bg-info-soft";
    case "DEADLINE":
      return "border-danger/30 bg-danger-soft text-danger hover:bg-danger-soft";
    case "REMINDER":
      return "border-warning/30 bg-warning-soft text-warning hover:bg-warning-soft";
    case "PERSONAL":
      return "border-success/30 bg-success-soft text-success hover:bg-success-soft";
    case "OTHER":
      return "border-line bg-subtle text-ink-soft hover:bg-sunken";
    default:
      return "border-info/30 bg-info-soft text-info hover:bg-info-soft";
  }
}

function entryClasses(entry: CalendarEntry): string {
  if (entry.kind === "EVENT") {
    return eventCategoryClasses(entry.category);
  }
  if (entry.overdue) {
    return "border-danger/30 bg-danger-soft text-danger hover:bg-danger-soft";
  }
  switch (entry.status) {
    case "COMPLETED":
      return "border-success/30 bg-success-soft text-success hover:bg-success-soft";
    case "BLOCKED":
      return "border-warning/30 bg-warning-soft text-warning hover:bg-warning-soft";
    case "IN_PROGRESS":
      return "border-info/30 bg-info-soft text-info hover:bg-info-soft";
    default:
      return "border-line bg-subtle text-ink-soft hover:bg-subtle";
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
      : entry.taskIdentifier || "Task";
  return (
    <span className="rounded-full bg-subtle px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted">
      {label}
    </span>
  );
}
