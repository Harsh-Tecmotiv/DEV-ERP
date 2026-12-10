import { CalendarEntry } from "@/lib/api";
import { addDays, entryOccursOn, isSameDay, startOfWeek } from "@/lib/calendar";
import { CalendarEntryPill } from "./CalendarEntryPill";

interface CalendarWeekProps {
  anchor: Date;
  entries: CalendarEntry[];
  onSelect: (entry: CalendarEntry) => void;
}

export function CalendarWeek({ anchor, entries, onSelect }: CalendarWeekProps) {
  const start = startOfWeek(anchor);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const today = new Date();

  return (
    <div className="grid grid-cols-1 gap-2 md:grid-cols-7">
      {days.map((day) => {
        const dayEntries = entries.filter((e) => entryOccursOn(e, day));
        return (
          <div
            key={day.toDateString()}
            className="flex min-h-[8rem] flex-col rounded-lg border border-slate-200 bg-white p-2"
          >
            <div
              className={`mb-2 flex items-baseline justify-between border-b border-slate-100 pb-1 ${
                isSameDay(day, today) ? "text-primary-600" : "text-slate-600"
              }`}
            >
              <span className="text-xs font-semibold uppercase tracking-wide">
                {day.toLocaleDateString(undefined, { weekday: "short" })}
              </span>
              <span className="text-sm font-bold">{day.getDate()}</span>
            </div>
            <div className="space-y-1">
              {dayEntries.length === 0 ? (
                <p className="py-2 text-center text-[11px] text-slate-300">—</p>
              ) : (
                dayEntries.map((entry) => (
                  <CalendarEntryPill
                    key={`${entry.id}-${day.getDate()}`}
                    entry={entry}
                    onClick={onSelect}
                  />
                ))
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
