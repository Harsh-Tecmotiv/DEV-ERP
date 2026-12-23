import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, CheckCircle2, Gauge, Settings } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { workloadApi } from "@/lib/api";
import { Role } from "@erp/shared";

const LEVEL_STYLES: Record<string, string> = {
  NORMAL: "bg-success-soft text-success border-success/30",
  HIGH: "bg-warning-soft text-warning border-warning/30",
  OVERLOADED: "bg-danger-soft text-danger border-danger/30",
};

export default function WorkloadPage() {
  const { user } = useAuth();
  const [data, setData] = useState<Awaited<ReturnType<typeof workloadApi.getOverview>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"ALL" | "NORMAL" | "HIGH" | "OVERLOADED">("ALL");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    workloadApi
      .getOverview()
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || "Failed to load workload overview");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const employees = (data?.employees ?? []).filter((e) =>
    filter === "ALL" ? true : e.level === filter,
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-xl font-bold text-ink sm:text-2xl">
            Team Workload Overview
          </h1>
          <p className="text-xs text-ink-soft sm:text-sm">
            Assignment-support indicator based on active difficulty weights (not a productivity rating).
          </p>
        </div>
        {user?.role === Role.ADMIN ? (
          <Link
            to="/settings"
            className="inline-flex items-center gap-1.5 self-start rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink hover:bg-subtle"
          >
            <Settings className="h-3.5 w-3.5" />
            Configure Weights & Thresholds
          </Link>
        ) : null}
      </div>

      {data ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-line bg-surface p-4">
            <p className="text-xs text-ink-soft">Employees</p>
            <p className="mt-1 text-2xl font-bold text-ink">
              {data.summary.totalEmployees}
            </p>
          </div>
          <div className="rounded-2xl border border-success/30 bg-success-soft p-4">
            <p className="text-xs text-success">Normal (0–{data.config.thresholds.normalMax})</p>
            <p className="mt-1 text-2xl font-bold text-success">
              {data.summary.normalCount}
            </p>
          </div>
          <div className="rounded-2xl border border-warning/30 bg-warning-soft p-4">
            <p className="text-xs text-warning">
              High ({data.config.thresholds.normalMax + 1}–{data.config.thresholds.highMax})
            </p>
            <p className="mt-1 text-2xl font-bold text-warning">
              {data.summary.highCount}
            </p>
          </div>
          <div className="rounded-2xl border border-danger/30 bg-danger-soft p-4">
            <p className="text-xs text-danger">Overloaded (&gt;{data.config.thresholds.highMax})</p>
            <p className="mt-1 text-2xl font-bold text-danger">
              {data.summary.overloadedCount}
            </p>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {(["ALL", "OVERLOADED", "HIGH", "NORMAL"] as const).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
              filter === key
                ? "bg-ink text-on-accent"
                : "border border-line bg-surface text-ink-soft hover:bg-subtle"
            }`}
          >
            {key === "ALL" ? "All" : key}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-36 animate-pulse rounded-2xl bg-surface p-4" />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-danger/30 bg-danger-soft p-4 text-sm text-danger">
          {error}
        </div>
      ) : employees.length === 0 ? (
        <div className="rounded-2xl border border-line bg-surface p-8 text-center text-sm text-ink-soft">
          <Gauge className="mx-auto mb-2 h-8 w-8 text-muted" />
          No employees match this filter.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {employees.map((emp) => (
            <div
              key={emp.employeeId}
              className="rounded-2xl border border-line bg-surface p-4 shadow-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink">
                    {emp.email}
                  </p>
                  <p className="text-xs text-muted">
                    {emp.department || "General"}
                  </p>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    LEVEL_STYLES[emp.level] || LEVEL_STYLES.NORMAL
                  }`}
                >
                  {emp.level === "OVERLOADED" ? (
                    <AlertTriangle className="h-3 w-3" />
                  ) : (
                    <CheckCircle2 className="h-3 w-3" />
                  )}
                  {emp.level}
                </span>
              </div>

              <div className="mt-3 flex items-baseline justify-between rounded-xl bg-subtle px-3 py-2">
                <span className="text-xs text-ink-soft">Workload Score</span>
                <span className="text-lg font-bold text-ink">
                  {emp.totalScore} pts{" "}
                  <span className="text-[11px] font-normal text-muted">
                    ({emp.actionableScore} active / {emp.blockedScore} blocked)
                  </span>
                </span>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-lg bg-subtle p-1.5">
                  <p className="font-semibold text-ink">{emp.activeProjectsCount}</p>
                  <p className="text-[10px] text-muted">Projects</p>
                </div>
                <div className="rounded-lg bg-subtle p-1.5">
                  <p className="font-semibold text-ink">{emp.activeTasksCount}</p>
                  <p className="text-[10px] text-muted">Tasks</p>
                </div>
                <div className="rounded-lg bg-subtle p-1.5">
                  <p className="font-semibold text-ink">{emp.activeSubtasksCount}</p>
                  <p className="text-[10px] text-muted">Subtasks</p>
                </div>
              </div>

              <div className="mt-2.5 flex items-center justify-between text-[11px] text-ink-soft">
                <span>
                  Overdue:{" "}
                  <strong className={emp.overdueCount > 0 ? "text-danger" : "text-ink"}>
                    {emp.overdueCount}
                  </strong>
                </span>
                <span>
                  Blocked:{" "}
                  <strong className={emp.blockedCount > 0 ? "text-warning" : "text-ink"}>
                    {emp.blockedCount}
                  </strong>
                </span>
                <span>
                  Due 7d: <strong className="text-ink">{emp.upcomingDeadlinesCount}</strong>
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
