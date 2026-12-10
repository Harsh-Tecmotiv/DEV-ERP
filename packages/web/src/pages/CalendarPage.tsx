import { useCallback, useEffect, useState } from "react";
import {
  CalendarEntry,
  CalendarEventItem,
  CalendarFilters as CalendarFiltersState,
  CalendarResponse,
  CalendarView,
  WorkloadResponse,
  calendarApi,
  calendarEventsApi,
} from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import {
  addDays,
  addMonths,
  formatFullDate,
  formatMonthLabel,
  parseDateKey,
  startOfWeek,
  toDateKey,
} from "@/lib/calendar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
} from "lucide-react";
import { CalendarMonth } from "@/components/calendar/CalendarMonth";
import { CalendarWeek } from "@/components/calendar/CalendarWeek";
import { CalendarDay } from "@/components/calendar/CalendarDay";
import { UpcomingTasks } from "@/components/calendar/UpcomingTasks";
import { CalendarFilters } from "@/components/calendar/CalendarFilters";
import { WorkloadPanel } from "@/components/calendar/WorkloadPanel";
import { CalendarEntryModal } from "@/components/calendar/CalendarEntryModal";
import { CalendarEventModal } from "@/components/calendar/CalendarEventModal";

const VIEWS: { value: CalendarView; label: string }[] = [
  { value: "month", label: "Month" },
  { value: "week", label: "Week" },
  { value: "day", label: "Day" },
];

function rangeLabel(view: CalendarView, anchor: Date): string {
  if (view === "month") return formatMonthLabel(anchor);
  if (view === "day") return formatFullDate(anchor);
  const start = startOfWeek(anchor);
  const end = addDays(start, 6);
  return `${start.toLocaleDateString(undefined, { month: "short", day: "numeric" })} – ${end.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`;
}

export default function CalendarPage() {
  const { user } = useAuth();
  const [view, setView] = useState<CalendarView>("month");
  const [anchor, setAnchor] = useState(new Date());
  const [filters, setFilters] = useState<CalendarFiltersState>({});
  const [data, setData] = useState<CalendarResponse | null>(null);
  const [workload, setWorkload] = useState<WorkloadResponse | null>(null);
  const [workloadLoading, setWorkloadLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<CalendarEntry | null>(null);
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [eventDate, setEventDate] = useState(() => toDateKey(new Date()));
  const [selectedEvent, setSelectedEvent] = useState<CalendarEventItem | null>(null);
  const [loadingEvent, setLoadingEvent] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await calendarApi.list({
        view,
        date: toDateKey(anchor),
        ...filters,
      });
      setData(res);

      setWorkloadLoading(true);
      calendarApi
        .workload({
          startDate: res.range.start,
          endDate: res.range.end,
          assigneeId: filters.assigneeId,
          subAdminId: filters.subAdminId,
        })
        .then(setWorkload)
        .catch(() => setWorkload(null))
        .finally(() => setWorkloadLoading(false));
    } catch (err: any) {
      setError(err?.message || "Failed to load the calendar");
    } finally {
      setLoading(false);
    }
  }, [view, anchor, filters]);

  useEffect(() => {
    void load();
  }, [load]);

  const shift = (direction: number) => {
    setAnchor((current) =>
      view === "month"
        ? addMonths(current, direction)
        : addDays(current, view === "week" ? 7 * direction : direction),
    );
  };

  const entries = data?.entries ?? [];
  const summary = data?.summary;
  const role = user?.role ?? "EMPLOYEE";
  const canSchedule = role === "ADMIN" || role === "SUB_ADMIN";

  const openNewEvent = (day: Date) => {
    setSelectedEvent(null);
    setEventDate(toDateKey(day));
    setEventModalOpen(true);
  };

  const handleSelectEntry = async (entry: CalendarEntry) => {
    if (entry.kind !== "EVENT") {
      setSelected(entry);
      return;
    }
    setEventModalOpen(true);
    setLoadingEvent(true);
    setSelectedEvent(null);
    try {
      const full = await calendarEventsApi.get(entry.id);
      setSelectedEvent(full);
    } catch (err: any) {
      setError(err?.message || "Failed to load event details");
      setEventModalOpen(false);
    } finally {
      setLoadingEvent(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Calendar</h1>
          <p className="text-slate-500">
            {role === "EMPLOYEE"
              ? "Your tasks, deadlines, and work plans."
              : role === "SUB_ADMIN"
                ? "Your team's tasks, deadlines, and work plans."
                : "Organization-wide tasks, deadlines, and work plans."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={() => openNewEvent(anchor)}>
            <Plus className="mr-1.5 h-4 w-4" /> New Event
          </Button>
          <div className="flex rounded-lg border border-slate-200 bg-white p-1">
            {VIEWS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setView(option.value)}
                className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                  view === option.value
                    ? "bg-primary-600 text-white"
                    : "text-slate-500 hover:bg-slate-100"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <CalendarFilters
        role={role}
        filters={filters}
        onChange={(next) => {
          setFilters(next);
          // Keep the visible period in sync with an explicit date filter.
          if (next.startDate) setAnchor(parseDateKey(next.startDate));
        }}
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => shift(-1)}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => setAnchor(new Date())}>
            Today
          </Button>
          <Button variant="outline" size="sm" onClick={() => shift(1)}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
        <h2 className="text-lg font-semibold text-slate-800">
          {rangeLabel(view, anchor)}
        </h2>
      </div>

      {summary ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Card>
            <CardContent className="flex items-center gap-3 p-4">
              <CalendarDays className="h-5 w-5 text-primary-600" />
              <div>
                <p className="text-xs text-slate-400">Tasks in view</p>
                <p className="text-lg font-bold text-slate-800">
                  {summary.totalTasks}
                </p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="flex items-center gap-3 p-4">
              <CheckCircle2 className="h-5 w-5 text-green-600" />
              <div>
                <p className="text-xs text-slate-400">Completed</p>
                <p className="text-lg font-bold text-slate-800">
                  {summary.completed}
                </p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="flex items-center gap-3 p-4">
              <AlertCircle className="h-5 w-5 text-red-500" />
              <div>
                <p className="text-xs text-slate-400">Overdue</p>
                <p className="text-lg font-bold text-slate-800">
                  {summary.overdue}
                </p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="flex items-center gap-3 p-4">
              <Clock className="h-5 w-5 text-amber-500" />
              <div>
                <p className="text-xs text-slate-400">Due today</p>
                <p className="text-lg font-bold text-slate-800">
                  {summary.dueToday}
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0">
          {loading ? (
            <div className="space-y-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="h-16 animate-pulse rounded-lg border border-slate-100 bg-slate-50"
                />
              ))}
            </div>
          ) : error ? (
            <div className="rounded-lg border border-red-100 bg-red-50/50 py-12 text-center">
              <AlertCircle className="mx-auto mb-2 h-8 w-8 text-red-500" />
              <p className="text-sm text-slate-600">{error}</p>
              <Button
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={() => void load()}
              >
                Retry
              </Button>
            </div>
          ) : view === "month" ? (
            <>
              <div className="hidden md:block">
                <CalendarMonth
                  anchor={anchor}
                  entries={entries}
                  onSelect={(entry) => void handleSelectEntry(entry)}
                  onAddEvent={openNewEvent}
                  onSelectDay={(day) => {
                    setAnchor(day);
                    setView("day");
                  }}
                />
              </div>
              <div className="md:hidden">
                <CalendarDay
                  anchor={anchor}
                  entries={entries}
                  onSelect={(entry) => void handleSelectEntry(entry)}
                />
              </div>
            </>
          ) : view === "week" ? (
            <>
              <div className="hidden md:block">
                <CalendarWeek
                  anchor={anchor}
                  entries={entries}
                  onSelect={(entry) => void handleSelectEntry(entry)}
                />
              </div>
              <div className="md:hidden">
                <CalendarDay
                  anchor={anchor}
                  entries={entries}
                  onSelect={(entry) => void handleSelectEntry(entry)}
                />
              </div>
            </>
          ) : (
            <CalendarDay
              anchor={anchor}
              entries={entries}
              onSelect={(entry) => void handleSelectEntry(entry)}
            />
          )}
        </div>

        <div className="space-y-4">
          <UpcomingTasks
            entries={data?.upcoming ?? []}
            onSelect={(entry) => void handleSelectEntry(entry)}
          />
          <WorkloadPanel data={workload} loading={workloadLoading} />
        </div>
      </div>

      <CalendarEntryModal
        entry={selected}
        open={!!selected}
        canSchedule={canSchedule}
        onClose={() => setSelected(null)}
        onSaved={() => void load()}
      />

      <CalendarEventModal
        open={eventModalOpen}
        role={role}
        initialDate={eventDate}
        event={selectedEvent}
        loadingEvent={loadingEvent}
        onClose={() => {
          setEventModalOpen(false);
          setSelectedEvent(null);
        }}
        onSaved={() => void load()}
      />
    </div>
  );
}
