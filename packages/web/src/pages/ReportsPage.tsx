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
  FileSpreadsheet,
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

type Tab = "overview" | "analytics" | "exports";

const TABS: { value: Tab; label: string }[] = [
  { value: "overview", label: "Overview" },
  { value: "analytics", label: "Analytics" },
  { value: "exports", label: "Exports" },
];

const CHART_COLORS = ["#0ea5e9", "#f59e0b", "#ef4444", "#22c55e"];

const STATUS_COLORS: Record<string, string> = {
  TODO: "#94a3b8",
  IN_PROGRESS: "#0ea5e9",
  BLOCKED: "#f59e0b",
  COMPLETED: "#22c55e",
};

const PRIORITY_COLORS: Record<string, string> = {
  LOW: "#94a3b8",
  MEDIUM: "#0ea5e9",
  HIGH: "#f59e0b",
  CRITICAL: "#ef4444",
};

const EXPORT_OPTIONS = [
  { type: "tasks", label: "Task records", managerOnly: false },
  { type: "daily-reports", label: "Daily reports", managerOnly: false },
  { type: "blocked-tasks", label: "Blocked tasks", managerOnly: false },
  { type: "date-summaries", label: "Date-wise summaries", managerOnly: false },
  { type: "employees", label: "Employee records", managerOnly: true },
  { type: "team-progress", label: "Team progress", managerOnly: true },
] as const;

const selectClass =
  "h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500";

function Stat({
  label,
  value,
  icon: Icon,
  tone = "text-primary-600",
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
          <p className="text-xs text-slate-400">{label}</p>
          <p className="text-lg font-bold text-slate-800">{value}</p>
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
          <div className="flex h-full items-center justify-center text-sm text-slate-400">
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
      ...overview.reportingHistory.map((r) => ({
        key: `report-${r.id}`,
        date: r.date,
        title: `Daily report ${r.status.toLowerCase()}`,
        subtitle: r.employee ?? "Report",
        tone: "text-primary-600",
      })),
      ...overview.upcomingDeadlines.map((t) => ({
        key: `task-${t.id}`,
        date: t.dueDate ? t.dueDate.slice(0, 10) : "unscheduled",
        title: t.title,
        subtitle: `Deadline · ${t.assignee ?? "Unassigned"}`,
        tone: "text-amber-600",
      })),
    ];
    return rows.sort((a, b) => a.date.localeCompare(b.date));
  }, [overview]);

  const activeFilters = Object.values(filters).filter(Boolean).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Reports & Analytics</h1>
          <p className="text-slate-500">
            {role === "ADMIN"
              ? "Organization-wide performance and operational insight."
              : role === "SUB_ADMIN"
                ? "Your team's performance and operational insight."
                : "Your personal work history and progress."}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      {isManager ? (
        <div className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="space-y-1">
            <span className="text-xs font-medium text-slate-500">Employee</span>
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
              <span className="text-xs font-medium text-slate-500">Sub-Admin</span>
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
            <span className="text-xs font-medium text-slate-500">Status</span>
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
            <span className="text-xs font-medium text-slate-500">Priority</span>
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
            <span className="text-xs font-medium text-slate-500">From</span>
            <input
              type="date"
              className={selectClass}
              value={filters.startDate ?? ""}
              onChange={(e) => updateFilter("startDate", e.target.value)}
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium text-slate-500">To</span>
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

      <div className="flex w-fit rounded-lg border border-slate-200 bg-white p-1">
        {TABS.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => setTab(option.value)}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              tab === option.value
                ? "bg-primary-600 text-white"
                : "text-slate-500 hover:bg-slate-100"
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
      ) : tab === "overview" && overview && summary ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Stat label="Tasks" value={summary.totalTasks} icon={ListChecks} />
            <Stat
              label="Completed"
              value={summary.completed}
              icon={CheckCircle2}
              tone="text-green-600"
            />
            <Stat
              label="Pending"
              value={summary.pending}
              icon={Clock}
              tone="text-blue-600"
            />
            <Stat
              label="Blocked"
              value={summary.blocked}
              icon={XCircle}
              tone="text-amber-500"
            />
            <Stat
              label="Overdue"
              value={summary.overdue}
              icon={AlertCircle}
              tone="text-red-500"
            />
            <Stat
              label="Completion"
              value={`${summary.completionRate}%`}
              icon={BarChart3}
              tone="text-primary-600"
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Employee Activity</CardTitle>
              <p className="text-xs text-slate-400">
                Activity indicators, not a productivity score. Read them with
                priority, effort, and blocked time.
              </p>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {overview.employees.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-400">
                  No employee activity in this range.
                </p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-400">
                      <th className="px-2 py-2">Employee</th>
                      <th className="px-2 py-2">Assigned</th>
                      <th className="px-2 py-2">Done</th>
                      <th className="px-2 py-2">Pending</th>
                      <th className="px-2 py-2">Blocked</th>
                      <th className="px-2 py-2">Overdue</th>
                      <th className="px-2 py-2">Effort (h)</th>
                      <th className="px-2 py-2">Reports</th>
                      <th className="px-2 py-2">Compliance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.employees.map((row) => (
                      <tr
                        key={row.userId}
                        className="border-b border-slate-100 hover:bg-slate-50"
                      >
                        <td className="max-w-[16rem] truncate px-2 py-2 font-medium text-slate-800">
                          {row.email}
                        </td>
                        <td className="px-2 py-2">{row.assigned}</td>
                        <td className="px-2 py-2 text-green-700">{row.completed}</td>
                        <td className="px-2 py-2">{row.pending}</td>
                        <td className="px-2 py-2 text-amber-600">{row.blocked}</td>
                        <td className="px-2 py-2 text-red-600">{row.overdue}</td>
                        <td className="px-2 py-2">{row.effortHours}</td>
                        <td className="px-2 py-2">
                          {row.reportsSubmitted}
                          {row.reportsDraft ? ` (+${row.reportsDraft} draft)` : ""}
                        </td>
                        <td className="px-2 py-2">
                          <Badge
                            variant={
                              row.complianceRate >= 80
                                ? "success"
                                : row.complianceRate >= 50
                                  ? "warning"
                                  : "destructive"
                            }
                          >
                            {row.complianceRate}%
                          </Badge>
                        </td>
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
                    <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-400">
                      <th className="px-2 py-2">Sub-Admin</th>
                      <th className="px-2 py-2">Team</th>
                      <th className="px-2 py-2">Tasks</th>
                      <th className="px-2 py-2">Completed</th>
                      <th className="px-2 py-2">Blocked</th>
                      <th className="px-2 py-2">Reports</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.subAdmins.map((row) => (
                      <tr key={row.subAdminId} className="border-b border-slate-100">
                        <td className="px-2 py-2 font-medium text-slate-800">
                          {row.email}
                        </td>
                        <td className="px-2 py-2">{row.teamSize}</td>
                        <td className="px-2 py-2">{row.tasks}</td>
                        <td className="px-2 py-2 text-green-700">{row.completed}</td>
                        <td className="px-2 py-2 text-amber-600">{row.blocked}</td>
                        <td className="px-2 py-2">{row.reportsSubmitted}</td>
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
                  <p className="py-4 text-center text-sm text-slate-400">
                    Nothing blocked.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {overview.blockedTasks.map((task) => (
                      <li
                        key={task.id}
                        className="rounded-lg border border-amber-100 bg-amber-50/50 px-3 py-2"
                      >
                        <p className="text-sm font-medium text-slate-800">
                          {task.taskIdentifier} · {task.title}
                        </p>
                        <p className="text-xs text-slate-500">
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
                  <p className="py-4 text-center text-sm text-slate-400">
                    Nothing overdue.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {overview.overdueTasks.map((task) => (
                      <li
                        key={task.id}
                        className="rounded-lg border border-red-100 bg-red-50/50 px-3 py-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-medium text-slate-800">
                            {task.taskIdentifier} · {task.title}
                          </p>
                          <Badge variant="destructive">{task.priority}</Badge>
                        </div>
                        <p className="text-xs text-slate-500">
                          {task.assignee ?? "Unassigned"} ·{" "}
                          {task.dueDate
                            ? new Date(task.dueDate).toLocaleDateString()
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
            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Daily Reporting History</CardTitle>
                </CardHeader>
                <CardContent>
                  {overview.reportingHistory.length === 0 ? (
                    <p className="py-4 text-center text-sm text-slate-400">
                      No reports in this range.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100">
                      {overview.reportingHistory.map((report) => (
                        <li
                          key={report.id}
                          className="flex items-center justify-between gap-2 py-2 text-sm"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-slate-800">
                              {report.employee ?? "Employee"}
                            </p>
                            <p className="text-xs text-slate-400">{report.date}</p>
                          </div>
                          <Badge
                            variant={
                              report.status === "REVIEWED"
                                ? "success"
                                : report.status === "SUBMITTED"
                                  ? "info"
                                  : "outline"
                            }
                          >
                            {report.status}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Upcoming Deadlines</CardTitle>
                </CardHeader>
                <CardContent>
                  {overview.upcomingDeadlines.length === 0 ? (
                    <p className="py-4 text-center text-sm text-slate-400">
                      No upcoming deadlines.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100">
                      {overview.upcomingDeadlines.map((task) => (
                        <li
                          key={task.id}
                          className="flex items-center justify-between gap-2 py-2 text-sm"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-slate-800">
                              {task.title}
                            </p>
                            <p className="text-xs text-slate-400">
                              {task.assignee ?? "Unassigned"}
                            </p>
                          </div>
                          <span className="shrink-0 text-xs font-semibold text-slate-500">
                            {task.dueDate
                              ? new Date(task.dueDate).toLocaleDateString()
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
                  <p className="py-4 text-center text-sm text-slate-400">
                    Nothing on your timeline yet.
                  </p>
                ) : (
                  <ol className="relative space-y-3 border-l border-slate-200 pl-4">
                    {timeline.map((item) => (
                      <li key={item.key} className="relative">
                        <span className="absolute -left-[1.35rem] top-1.5 h-2 w-2 rounded-full bg-slate-300" />
                        <p className="text-sm font-medium text-slate-800">
                          {item.title}
                        </p>
                        <p className="text-xs text-slate-400">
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
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">
            {analytics.contextNote}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <ChartCard
              title="Task Distribution"
              empty={analytics.taskDistribution.every((d) => d.value === 0)}
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.taskDistribution}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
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
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line
                    type="monotone"
                    dataKey="completed"
                    name="Completed"
                    stroke="#22c55e"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="created"
                    name="Created"
                    stroke="#0ea5e9"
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
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis
                    dataKey="email"
                    tick={{ fontSize: 10 }}
                    tickFormatter={(value: string) => value.split("@")[0]}
                  />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="openTasks" name="Open tasks" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="blocked" name="Blocked" fill="#f59e0b" radius={[4, 4, 0, 0]} />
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

            <div className="lg:col-span-2">
              <ChartCard
                title="Daily Report Submission Trends"
                empty={analytics.reportSubmissionTrends.length === 0}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={analytics.reportSubmissionTrends}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line
                      type="monotone"
                      dataKey="submitted"
                      name="Submitted"
                      stroke="#22c55e"
                      strokeWidth={2}
                      dot={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="draft"
                      name="Draft"
                      stroke="#94a3b8"
                      strokeWidth={2}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </ChartCard>
            </div>
          </div>
        </div>
      ) : tab === "exports" ? (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FileSpreadsheet className="h-4 w-4 text-primary-600" />
                Excel Exports
              </CardTitle>
              <p className="text-xs text-slate-400">
                Each file contains the records your role is allowed to see,
                filtered by the controls above.
              </p>
            </CardHeader>
            <CardContent>
              {exportError ? (
                <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">
                  {exportError}
                </p>
              ) : null}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {EXPORT_OPTIONS.filter(
                  (option) => !option.managerOnly || isManager,
                ).map((option) => (
                  <button
                    key={option.type}
                    type="button"
                    onClick={() => void handleExport(option.type)}
                    disabled={exporting !== null}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-4 py-3 text-left text-sm font-medium text-slate-700 transition-colors hover:border-primary-300 hover:bg-primary-50/40 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <span className="flex items-center gap-2">
                      <Download className="h-4 w-4 text-primary-600" />
                      {option.label}
                    </span>
                    {exporting === option.type ? (
                      <Loader2 className="h-4 w-4 animate-spin text-primary-600" />
                    ) : null}
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Users className="h-4 w-4 text-primary-600" />
                What each export contains
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2 text-sm text-slate-600 sm:grid-cols-2">
              <p><strong>Employee records</strong> — email, role, department, manager, hire date.</p>
              <p><strong>Task records</strong> — status, priority, assignee, dates, effort.</p>
              <p><strong>Daily reports</strong> — full report fields and review comments.</p>
              <p><strong>Blocked tasks</strong> — blocker reason and blocked-since date.</p>
              <p><strong>Team progress</strong> — per-employee completion and compliance.</p>
              <p><strong>Date summaries</strong> — tasks created/completed and reports per day.</p>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
