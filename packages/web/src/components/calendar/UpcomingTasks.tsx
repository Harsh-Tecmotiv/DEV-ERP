import { formatDate } from "@/lib/calendar";
import { CalendarEntry } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CalendarClock } from "lucide-react";

interface UpcomingTasksProps {
  entries: CalendarEntry[];
  onSelect: (entry: CalendarEntry) => void;
}

export function UpcomingTasks({ entries, onSelect }: UpcomingTasksProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <CalendarClock className="h-4 w-4 text-primary" />
          Upcoming Tasks
        </CardTitle>
      </CardHeader>
      <CardContent>
        {entries.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">
            No upcoming deadlines.
          </p>
        ) : (
          <ul className="space-y-2">
            {entries.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  onClick={() => onSelect(entry)}
                  className="w-full rounded-lg border border-line px-3 py-2 text-left transition-colors hover:border-line hover:bg-subtle"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium text-ink">
                      {entry.title}
                    </span>
                    <span className="shrink-0 text-xs font-semibold text-muted">
                      {entry.due
                        ? formatDate(entry.due, {
                            month: "short",
                            day: "numeric",
                          })
                        : "—"}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted">
                    {entry.taskIdentifier} · {entry.assignee?.email ?? "Unassigned"}
                  </p>
                </button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
