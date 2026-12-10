import { CalendarEntry } from "@/lib/api";
import {
  entryOccursOn,
  isSameDay,
  monthGrid,
  toDateKey,
} from "@/lib/calendar";
import { CalendarEntryPill } from "./CalendarEntryPill";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MAX_PER_CELL = 3;

interface CalendarMonthProps {
  anchor: Date;
  entries: CalendarEntry[];
  onSelect: (entry: CalendarEntry) => void;
  onSelectDay: (day: Date) => void;
  onAddEvent?: (day: Date) => void;
}

export function CalendarMonth({
  anchor,
  entries,
  onSelect,
  onSelectDay,
  onAddEvent,
}: CalendarMonthProps) {
  const days = monthGrid(anchor);
  const today = new Date();

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
        {WEEKDAYS.map((day, idx) => (
          <div
            key={day}
            className={`px-1 py-2 text-center text-[11px] font-semibold uppercase tracking-wide sm:px-2 sm:text-xs ${
              idx >= 5 ? "bg-slate-100/70 text-slate-500" : "text-slate-400"
            }`}
          >
            <span className="sm:hidden">{day.charAt(0)}</span>
            <span className="hidden sm:inline">{day}</span>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((day) => {
          const dayEntries = entries.filter((e) => entryOccursOn(e, day));
          const outside = day.getMonth() !== anchor.getMonth();
          const isWeekend = day.getDay() === 0 || day.getDay() === 6;
          return (
            <div
              key={toDateKey(day)}
              onClick={() => onAddEvent?.(day)}
              className={`group min-h-[4.5rem] cursor-pointer border-b border-r border-slate-100 p-1 transition-colors hover:bg-primary-50/20 sm:min-h-[6.5rem] sm:p-1.5 md:min-h-[7rem] ${
                outside
                  ? "bg-slate-50/70"
                  : isWeekend
                    ? "bg-slate-50/80"
                    : "bg-white"
              }`}
            >
              <div className="mb-1 flex items-center justify-between">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectDay(day);
                  }}
                  title="Open day view"
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold sm:text-xs ${
                    isSameDay(day, today)
                      ? "bg-primary-600 text-white"
                      : outside
                        ? "text-slate-300 hover:bg-slate-100"
                        : isWeekend
                          ? "text-slate-500 hover:bg-slate-200/70"
                          : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {day.getDate()}
                </button>
                {dayEntries.length > MAX_PER_CELL ? (
                  <span className="text-[10px] font-medium text-slate-400">
                    {dayEntries.length}
                  </span>
                ) : onAddEvent ? (
                  <span className="text-[11px] font-medium text-slate-300 opacity-0 transition-opacity group-hover:opacity-100">
                    +
                  </span>
                ) : null}
              </div>
              <div className="space-y-0.5 sm:space-y-1">
                {dayEntries.slice(0, MAX_PER_CELL).map((entry, idx) => (
                  <div
                    key={`${entry.id}-${toDateKey(day)}`}
                    className={idx >= 2 ? "hidden sm:block" : undefined}
                  >
                    <CalendarEntryPill entry={entry} onClick={onSelect} />
                  </div>
                ))}
                {dayEntries.length > 2 ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectDay(day);
                    }}
                    className="w-full rounded px-1 py-0.5 text-left text-[10px] font-medium text-slate-500 hover:bg-slate-100 sm:hidden"
                  >
                    +{dayEntries.length - 2}
                  </button>
                ) : null}
                {dayEntries.length > MAX_PER_CELL ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectDay(day);
                    }}
                    className="hidden w-full rounded px-1.5 py-0.5 text-left text-[11px] font-medium text-slate-500 hover:bg-slate-100 sm:block"
                  >
                    +{dayEntries.length - MAX_PER_CELL} more
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
