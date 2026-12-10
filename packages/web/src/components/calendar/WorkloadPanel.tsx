import { WorkloadResponse } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Users } from "lucide-react";

interface WorkloadPanelProps {
  data: WorkloadResponse | null;
  loading: boolean;
}

export function WorkloadPanel({ data, loading }: WorkloadPanelProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Users className="h-4 w-4 text-primary-600" />
          Workload
        </CardTitle>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="h-14 animate-pulse rounded-lg border border-slate-100 bg-slate-50"
              />
            ))}
          </div>
        ) : !data || data.employees.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-400">
            No workload data for this range.
          </p>
        ) : (
          <ul className="space-y-3">
            {data.employees.map((employee) => (
              <li
                key={employee.userId}
                className="rounded-lg border border-slate-100 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-medium text-slate-800">
                    {employee.email}
                  </span>
                  {employee.overloaded ? (
                    <Badge variant="destructive">Overloaded</Badge>
                  ) : (
                    <Badge variant="success">OK</Badge>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                  <span>{employee.openTasks} open task(s)</span>
                  <span>{employee.effortHours}h estimated</span>
                  {employee.peakDay ? (
                    <span>
                      Peak {employee.peakDay.date}: {employee.peakDay.effortHours}
                      h / {employee.peakDay.taskCount} task(s)
                    </span>
                  ) : null}
                  {employee.overlapping.length > 0 ? (
                    <span className="text-amber-600">
                      {employee.overlapping.length} overlap(s)
                    </span>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
