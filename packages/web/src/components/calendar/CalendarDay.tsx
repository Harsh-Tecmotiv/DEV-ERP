import { CalendarEntry } from "@/lib/api";
import { entryOccursOn, formatFullDate, formatDate } from "@/lib/calendar";
import { CalendarEntryPill, EntryKindBadge } from "./CalendarEntryPill";

interface CalendarDayProps {
  anchor: Date;
  entries: CalendarEntry[];
  onSelect: (entry: CalendarEntry) => void;
}

export function CalendarDay({ anchor, entries, onSelect }: CalendarDayProps) {
  const dayEntries = entries.filter((e) => entryOccursOn(e, anchor));

  return (
    <div className="rounded-lg border border-line bg-surface">
      <div className="border-b border-line px-4 py-3">
        <h3 className="text-sm font-semibold text-ink">
          {formatFullDate(anchor)}
        </h3>
        <p className="text-xs text-muted">
          {dayEntries.length} entr{dayEntries.length === 1 ? "y" : "ies"}
        </p>
      </div>
      {dayEntries.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-muted">
          Nothing scheduled for this day.
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {dayEntries.map((entry) => (
            <li
              key={`${entry.id}-${entry.date}`}
              className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <EntryKindBadge entry={entry} />
                  <span className="truncate text-sm font-medium text-ink">
                    {entry.title}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted">
                  {entry.assignee?.email ?? "Unassigned"}
                  {entry.due
                    ? ` · due ${formatDate(entry.due)}`
                    : ""}
                </p>
              </div>
              <div className="w-full sm:w-56">
                <CalendarEntryPill entry={entry} onClick={onSelect} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
