import { formatDate } from "@/lib/calendar";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ReportAnalytics,
  ReportFilters,
  ReportOverview,
  reportsApi,
  usersApi,
} from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  ListChecks,
  Loader2,
  RefreshCw,
  Users,
  XCircle,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type Tab = "overview" | "analytics";

const TABS: { value: Tab; label: string }[] = [
  { value: "overview", label: "Overview" },
  { value: "analytics", label: "Analytics" },
];

const CHART_COLORS = ["rgb(var(--c-info))", "rgb(var(--c-warning))", "rgb(var(--c-danger))", "rgb(var(--c-success))"];

const STATUS_COLORS: Record<string, string> = {
  TODO: "rgb(var(--c-muted))",
  IN_PROGRESS: "rgb(var(--c-info))",
  BLOCKED: "rgb(var(--c-warning))",
  COMPLETED: "rgb(var(--c-success))",
};

const PRIORITY_COLORS: Record<string, string> = {
  LOW: "rgb(var(--c-muted))",
  MEDIUM: "rgb(var(--c-info))",
  HIGH: "rgb(var(--c-warning))",
  CRITICAL: "rgb(var(--c-danger))",
};

const selectClass =
  "h-9 w-full rounded-lg border border-line-strong bg-surface px-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary";

function Stat({
  label,
  value,
  icon: Icon,
  tone = "text-primary",
}: {
  label: string;
  value: number | string;
  icon: React.ElementType;
  tone?: string;
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-4">
        <Icon className={`h-5 w-5 ${tone}`} />
        <div>
          <p className="text-xs text-muted">{label}</p>
          <p className="text-lg font-bold text-ink">{value}</p>
        </div>
      </CardContent>
    </Card>
  );
}

function ChartCard({
  title,
  empty,
  children,
}: {
  title: string;
  empty: boolean;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="h-64">
        {empty ? (
          <div className="flex h-full items-center justify-center text-sm text-muted">
            No data for this range.
          </div>
        ) : (
          children
        )}
      </CardContent>
    </Card>
  );
}

export default function ReportsPage() {
  const { user } = useAuth();
  const role = user?.role ?? "EMPLOYEE";
  const isManager = role !== "EMPLOYEE";

  const [tab, setTab] = useState<Tab>("overview");
  const [filters, setFilters] = useState<ReportFilters>({});
  const [overview, setOverview] = useState<ReportOverview | null>(null);
  const [analytics, setAnalytics] = useState<ReportAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const [employees, setEmployees] = useState<{ id: string; email: string }[]>([]);
  const [subAdmins, setSubAdmins] = useState<{ id: string; email: string }[]>([]);

  useEffect(() => {
    if (role === "EMPLOYEE") return;
    usersApi.listAll({ role: "EMPLOYEE" })
      .then((res) => setEmployees(res.users))
      .catch(() => setEmployees([]));
    if (role === "ADMIN") {
      usersApi.listAll({ role: "SUB_ADMIN" })
        .then((res) => setSubAdmins(res.users))
        .catch(() => setSubAdmins([]));
    }
  }, [role]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [overviewRes, analyticsRes] = await Promise.all([
        reportsApi.overview(filters),
        reportsApi.analytics(filters),
      ]);
      setOverview(overviewRes);
      setAnalytics(analyticsRes);
    } catch (err: any) {
      setError(err?.message || "Failed to load reports");
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    void load();
  }, [load]);

  const updateFilter = (key: keyof ReportFilters, value: string) =>
    setFilters((current) => ({ ...current, [key]: value || undefined }));

  const handleExport = async (type: string) => {
    setExporting(type);
    setExportError(null);
    try {
      await reportsApi.download(type, filters);
    } catch (err: any) {
      setExportError(err?.message || "Export failed");
    } finally {
      setExporting(null);
    }
  };

  const summary = overview?.summary;
  const timeline = useMemo(() => {
    if (!overview) return [];
    const rows = [
      ...overview.upcomingDeadlines.map((t) => ({
        key: `task-${t.id}`,
        date: t.dueDate ? t.dueDate.slice(0, 10) : "unscheduled",
        title: t.title,
        subtitle: `Deadline · ${t.assignee ?? "Unassigned"}`,
        tone: "text-warning",
      })),
    ];
    return rows.sort((a, b) => a.date.localeCompare(b.date));
  }, [overview]);

  const activeFilters = Object.values(filters).filter(Boolean).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-ink">Reports & Analytics</h1>
          <p className="text-muted">
            {role === "ADMIN"
              ? "Organization-wide performance and operational insight."
              : role === "SUB_ADMIN"
                ? "Your team's performance and operational insight."
                : "Your personal work history and progress."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isManager ? (
            <>
              <Button
                size="sm"
                onClick={() => void handleExport("work-report")}
                disabled={exporting !== null}
              >
                {exporting === "work-report" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                Download work report (Excel)
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void handleExport("employees")}
                disabled={exporting !== null}
              >
                <Users className="h-4 w-4" /> Employee list
              </Button>
            </>
          ) : null}
          <Button variant="outline" size="sm" onClick={() => void load()}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </div>
      </div>

      {isManager ? (
        <p className="text-sm text-muted">
          The work report has a summary per person, work done, work still open
          and blockers. It follows the person, team, dates and priority chosen
          below; with no dates it covers the last 30 days.
        </p>
      ) : null}

      {exportError ? (
        <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
          {exportError}
        </p>
      ) : null}

      {isManager ? (
        <div className="grid gap-3 rounded-lg border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">Employee</span>
            <select
              className={selectClass}
              value={filters.assigneeId ?? ""}
              onChange={(e) => updateFilter("assigneeId", e.target.value)}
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
              <span className="text-xs font-medium text-muted">Sub-Admin</span>
              <select
                className={selectClass}
                value={filters.subAdminId ?? ""}
                onChange={(e) => updateFilter("subAdminId", e.target.value)}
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
            <span className="text-xs font-medium text-muted">Status</span>
            <select
              className={selectClass}
              value={filters.status ?? ""}
              onChange={(e) => updateFilter("status", e.target.value)}
            >
              <option value="">All statuses</option>
              <option value="TODO">To do</option>
              <option value="IN_PROGRESS">In progress</option>
              <option value="BLOCKED">Blocked</option>
              <option value="COMPLETED">Completed</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">Priority</span>
            <select
              className={selectClass}
              value={filters.priority ?? ""}
              onChange={(e) => updateFilter("priority", e.target.value)}
            >
              <option value="">All priorities</option>
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="CRITICAL">Critical</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">From</span>
            <input
              type="date"
              className={selectClass}
              value={filters.startDate ?? ""}
              onChange={(e) => updateFilter("startDate", e.target.value)}
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">To</span>
            <input
              type="date"
              className={selectClass}
              value={filters.endDate ?? ""}
              onChange={(e) => updateFilter("endDate", e.target.value)}
            />
          </label>
          {activeFilters > 0 ? (
            <div className="flex items-end">
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => setFilters({})}
              >
                Clear filters
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="flex w-fit rounded-lg border border-line bg-surface p-1">
        {TABS.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => setTab(option.value)}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              tab === option.value
                ? "bg-primary text-on-accent"
                : "text-muted hover:bg-subtle"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-16 animate-pulse rounded-lg border border-line bg-subtle"
            />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-lg border border-danger/30 bg-danger-soft py-12 text-center">
          <AlertCircle className="mx-auto mb-2 h-8 w-8 text-danger" />
          <p className="text-sm text-ink-soft">{error}</p>
          <Button
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={() => void load()}
          >
            Retry
          </Button>
        </div>
      ) : tab === "overview" && overview && summary ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Stat label="Tasks" value={summary.totalTasks} icon={ListChecks} />
            <Stat
              label="Completed"
              value={summary.completed}
              icon={CheckCircle2}
              tone="text-success"
            />
            <Stat
              label="Pending"
              value={summary.pending}
              icon={Clock}
              tone="text-info"
            />
            <Stat
              label="Blocked"
              value={summary.blocked}
              icon={XCircle}
              tone="text-warning"
            />
            <Stat
              label="Overdue"
              value={summary.overdue}
              icon={AlertCircle}
              tone="text-danger"
            />
            <Stat
              label="Completion"
              value={`${summary.completionRate}%`}
              icon={BarChart3}
              tone="text-primary"
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Employee Activity</CardTitle>
              <p className="text-xs text-muted">
                Activity indicators, not a productivity score. Read them with
                priority, effort, and blocked time.
              </p>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {overview.employees.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted">
                  No employee activity in this range.
                </p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-line text-left text-xs uppercase text-muted">
                      <th className="px-2 py-2">Employee</th>
                      <th className="px-2 py-2">Assigned</th>
                      <th className="px-2 py-2">Done</th>
                      <th className="px-2 py-2">Pending</th>
                      <th className="px-2 py-2">Blocked</th>
                      <th className="px-2 py-2">Overdue</th>
                      <th className="px-2 py-2">Effort (h)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.employees.map((row) => (
                      <tr
                        key={row.userId}
                        className="border-b border-line hover:bg-subtle"
                      >
                        <td className="max-w-[16rem] truncate px-2 py-2 font-medium text-ink">
                          {row.email}
                        </td>
                        <td className="px-2 py-2">{row.assigned}</td>
                        <td className="px-2 py-2 text-success">{row.completed}</td>
                        <td className="px-2 py-2">{row.pending}</td>
                        <td className="px-2 py-2 text-warning">{row.blocked}</td>
                        <td className="px-2 py-2 text-danger">{row.overdue}</td>
                        <td className="px-2 py-2">{row.effortHours}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>

          {overview.subAdmins.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Sub-Admin Teams</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-line text-left text-xs uppercase text-muted">
                      <th className="px-2 py-2">Sub-Admin</th>
                      <th className="px-2 py-2">Team</th>
                      <th className="px-2 py-2">Tasks</th>
                      <th className="px-2 py-2">Completed</th>
                      <th className="px-2 py-2">Blocked</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.subAdmins.map((row) => (
                      <tr key={row.subAdminId} className="border-b border-line">
                        <td className="px-2 py-2 font-medium text-ink">
                          {row.email}
                        </td>
                        <td className="px-2 py-2">{row.teamSize}</td>
                        <td className="px-2 py-2">{row.tasks}</td>
                        <td className="px-2 py-2 text-success">{row.completed}</td>
                        <td className="px-2 py-2 text-warning">{row.blocked}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          ) : null}

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Blocked Tasks</CardTitle>
              </CardHeader>
              <CardContent>
                {overview.blockedTasks.length === 0 ? (
                  <p className="py-4 text-center text-sm text-muted">
                    Nothing blocked.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {overview.blockedTasks.map((task) => (
                      <li
                        key={task.id}
                        className="rounded-lg border border-warning/30 bg-warning-soft px-3 py-2"
                      >
                        <p className="text-sm font-medium text-ink">
                          {task.taskIdentifier} · {task.title}
                        </p>
                        <p className="text-xs text-muted">
                          {task.assignee ?? "Unassigned"} ·{" "}
                          {task.reason ?? "No reason recorded"}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Overdue Tasks</CardTitle>
              </CardHeader>
              <CardContent>
                {overview.overdueTasks.length === 0 ? (
                  <p className="py-4 text-center text-sm text-muted">
                    Nothing overdue.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {overview.overdueTasks.map((task) => (
                      <li
                        key={task.id}
                        className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-medium text-ink">
                            {task.taskIdentifier} · {task.title}
                          </p>
                          <Badge variant="destructive">{task.priority}</Badge>
                        </div>
                        <p className="text-xs text-muted">
                          {task.assignee ?? "Unassigned"} ·{" "}
                          {task.dueDate
                            ? formatDate(task.dueDate)
                            : "no due date"}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>

          {isManager ? (
            <div className="grid gap-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Upcoming Deadlines</CardTitle>
                </CardHeader>
                <CardContent>
                  {overview.upcomingDeadlines.length === 0 ? (
                    <p className="py-4 text-center text-sm text-muted">
                      No upcoming deadlines.
                    </p>
                  ) : (
                    <ul className="divide-y divide-line">
                      {overview.upcomingDeadlines.map((task) => (
                        <li
                          key={task.id}
                          className="flex items-center justify-between gap-2 py-2 text-sm"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-ink">
                              {task.title}
                            </p>
                            <p className="text-xs text-muted">
                              {task.assignee ?? "Unassigned"}
                            </p>
                          </div>
                          <span className="shrink-0 text-xs font-semibold text-muted">
                            {task.dueDate
                              ? formatDate(task.dueDate)
                              : "—"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            </div>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Work Timeline</CardTitle>
              </CardHeader>
              <CardContent>
                {timeline.length === 0 ? (
                  <p className="py-4 text-center text-sm text-muted">
                    Nothing on your timeline yet.
                  </p>
                ) : (
                  <ol className="relative space-y-3 border-l border-line pl-4">
                    {timeline.map((item) => (
                      <li key={item.key} className="relative">
                        <span className="absolute -left-[1.35rem] top-1.5 h-2 w-2 rounded-full bg-line-strong" />
                        <p className="text-sm font-medium text-ink">
                          {item.title}
                        </p>
                        <p className="text-xs text-muted">
                          {item.date} · {item.subtitle}
                        </p>
                      </li>
                    ))}
                  </ol>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      ) : tab === "analytics" && analytics ? (
        <div className="space-y-4">
          <div className="rounded-lg border border-warning/30 bg-warning-soft px-4 py-2 text-sm text-warning">
            {analytics.contextNote}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <ChartCard
              title="Task Distribution"
              empty={analytics.taskDistribution.every((d) => d.value === 0)}
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.taskDistribution}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--c-line))" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="value" name="Tasks" radius={[4, 4, 0, 0]}>
                    {analytics.taskDistribution.map((entry) => (
                      <Cell
                        key={entry.name}
                        fill={STATUS_COLORS[entry.name] ?? CHART_COLORS[0]}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard
              title="Completion Trends"
              empty={analytics.completionTrends.length === 0}
            >
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={analytics.completionTrends}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--c-line))" />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line
                    type="monotone"
                    dataKey="completed"
                    name="Completed"
                    stroke="rgb(var(--c-success))"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="created"
                    name="Created"
                    stroke="rgb(var(--c-info))"
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard
              title="Employee Workload"
              empty={analytics.employeeWorkload.length === 0}
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.employeeWorkload}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--c-line))" />
                  <XAxis
                    dataKey="email"
                    tick={{ fontSize: 10 }}
                    tickFormatter={(value: string) => value.split("@")[0]}
                  />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="openTasks" name="Open tasks" fill="rgb(var(--c-info))" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="blocked" name="Blocked" fill="rgb(var(--c-warning))" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard
              title="Priority Distribution"
              empty={analytics.priorityDistribution.every((d) => d.value === 0)}
            >
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={analytics.priorityDistribution}
                    dataKey="value"
                    nameKey="name"
                    outerRadius={80}
                    label={(props: any) => `${props.name}: ${props.value}`}
                  >
                    {analytics.priorityDistribution.map((entry) => (
                      <Cell
                        key={entry.name}
                        fill={PRIORITY_COLORS[entry.name] ?? CHART_COLORS[0]}
                      />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </ChartCard>

          </div>
        </div>
      ) : null}
    </div>
  );
}
