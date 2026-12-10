import { useEffect, useState } from "react";
import { CalendarFilters as CalendarFiltersState, usersApi } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { ChevronDown, Filter, X } from "lucide-react";

const selectClass =
  "h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500";

interface CalendarFiltersProps {
  role: string;
  filters: CalendarFiltersState;
  onChange: (next: CalendarFiltersState) => void;
}

export function CalendarFilters({
  role,
  filters,
  onChange,
}: CalendarFiltersProps) {
  const [employees, setEmployees] = useState<{ id: string; email: string }[]>([]);
  const [subAdmins, setSubAdmins] = useState<{ id: string; email: string }[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (role === "EMPLOYEE") return;
    usersApi
      .list({ role: "EMPLOYEE", limit: 100 })
      .then((res) => setEmployees(res.users))
      .catch(() => setEmployees([]));
    if (role === "ADMIN") {
      usersApi
        .list({ role: "SUB_ADMIN", limit: 100 })
        .then((res) => setSubAdmins(res.users))
        .catch(() => setSubAdmins([]));
    }
  }, [role]);

  if (role === "EMPLOYEE") return null;

  const update = (key: keyof CalendarFiltersState, value: string) =>
    onChange({ ...filters, [key]: value || undefined });

  const activeCount = Object.values(filters).filter(Boolean).length;

  return (
    <div className="rounded-lg border border-slate-200 bg-white">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-4 py-2.5 text-sm font-medium text-slate-600"
      >
        <span className="flex items-center gap-2">
          <Filter className="h-4 w-4" />
          Filters
          {activeCount > 0 ? (
            <span className="rounded-full bg-primary-100 px-2 text-xs font-semibold text-primary-700">
              {activeCount}
            </span>
          ) : null}
        </span>
        <ChevronDown
          className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open ? (
        <div className="grid gap-3 border-t border-slate-100 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="space-y-1">
            <span className="text-xs font-medium text-slate-500">Employee</span>
            <select
              className={selectClass}
              value={filters.assigneeId ?? ""}
              onChange={(e) => update("assigneeId", e.target.value)}
            >
              <option value="">All employees</option>
              {employees.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.email}
                </option>
              ))}
            </select>
          </label>

          {role === "ADMIN" ? (
            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-500">
                Sub-Admin
              </span>
              <select
                className={selectClass}
                value={filters.subAdminId ?? ""}
                onChange={(e) => update("subAdminId", e.target.value)}
              >
                <option value="">All teams</option>
                {subAdmins.map((subAdmin) => (
                  <option key={subAdmin.id} value={subAdmin.id}>
                    {subAdmin.email}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          <label className="space-y-1">
            <span className="text-xs font-medium text-slate-500">Status</span>
            <select
              className={selectClass}
              value={filters.status ?? ""}
              onChange={(e) => update("status", e.target.value)}
            >
              <option value="">All statuses</option>
              <option value="TODO">To do</option>
              <option value="IN_PROGRESS">In progress</option>
              <option value="BLOCKED">Blocked</option>
              <option value="COMPLETED">Completed</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-xs font-medium text-slate-500">Priority</span>
            <select
              className={selectClass}
              value={filters.priority ?? ""}
              onChange={(e) => update("priority", e.target.value)}
            >
              <option value="">All priorities</option>
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="CRITICAL">Critical</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-xs font-medium text-slate-500">From</span>
            <input
              type="date"
              className={selectClass}
              value={filters.startDate ?? ""}
              onChange={(e) => update("startDate", e.target.value)}
            />
          </label>

          <label className="space-y-1">
            <span className="text-xs font-medium text-slate-500">To</span>
            <input
              type="date"
              className={selectClass}
              value={filters.endDate ?? ""}
              onChange={(e) => update("endDate", e.target.value)}
            />
          </label>

          {activeCount > 0 ? (
            <div className="flex items-end">
              <Button
                variant="outline"
                size="sm"
                onClick={() => onChange({})}
                className="w-full"
              >
                <X className="h-4 w-4" /> Clear filters
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
