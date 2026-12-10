import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  dailyReportsApi,
  DailyReport,
  DailyReportDashboard,
} from "@/lib/api";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ReportDetailsModal } from "@/components/reports/ReportDetailsModal";
import {
  AlertCircle,
  Clock,
  FileText,
  Users,
  TrendingDown,
  Activity,
  Ban,
} from "lucide-react";

function statusBadge(status: string) {
  switch (status) {
    case "SUBMITTED":
      return <Badge variant="info">Submitted</Badge>;
    case "REVIEWED":
      return <Badge variant="success">Reviewed</Badge>;
    case "DRAFT":
      return <Badge variant="warning">Draft</Badge>;
    case "MISSING":
      return <Badge variant="outline">Missing</Badge>;
    default:
      return <Badge variant="outline">{status}</Badge>;
  }
}

export default function DailyReportsManagerPage() {
  const [stats, setStats] = useState<DailyReportDashboard | null>(null);
  const [reports, setReports] = useState<DailyReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("");
  const [employeeFilter, setEmployeeFilter] = useState("");
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedReportId, setSelectedReportId] = useState<string | null>(
    searchParams.get("report"),
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [statsRes, reportsRes] = await Promise.all([
        dailyReportsApi.dashboard(),
        dailyReportsApi.list({ page: 1, limit: 100 }),
      ]);
      setStats(statsRes);
      setReports(reportsRes.reports);
    } catch (err: any) {
      setError(err?.message || "Failed to load reporting data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filteredReports = useMemo(
    () =>
      reports.filter((r) => {
        if (statusFilter && r.status !== statusFilter) return false;
        if (
          employeeFilter &&
          !r.user?.email?.toLowerCase().includes(employeeFilter.toLowerCase())
        ) {
          return false;
        }
        return true;
      }),
    [reports, statusFilter, employeeFilter],
  );

  if (loading) return <ManagerDashboardSkeleton />;
  if (error) return <DashboardError error={error} />;
  if (!stats) return <DashboardEmpty />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Team Reports</h1>
          <p className="text-slate-500">
            Daily work reporting overview for your team.
          </p>
        </div>
        <Button variant="outline" onClick={load}>
          Refresh
        </Button>
      </div>

      {/* Stats overview */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Reports Submitted Today"
          value={stats.submittedToday}
          icon={FileText}
          color="green"
        />
        <StatCard
          title="Pending (Draft)"
          value={stats.pendingReports}
          icon={Clock}
          color="amber"
        />
        <StatCard
          title="Team Members"
          value={stats.totalEmployees}
          icon={Users}
          color="blue"
        />
        <StatCard
          title="Not Submitted Today"
          value={stats.employeesWithoutReport}
          icon={TrendingDown}
          color="red"
        />
      </div>

      {/* Today's work summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <SummaryCard
          title="Work completed"
          value={stats.todaySummary.completed}
          icon={FileText}
          hint="Submitted reports with completed work"
        />
        <SummaryCard
          title="Work in progress"
          value={stats.todaySummary.inProgress}
          icon={Activity}
          hint="Submitted reports with ongoing work"
        />
        <SummaryCard
          title="Reported blockers"
          value={stats.todaySummary.blockers}
          icon={Ban}
          hint="Submitted reports with blockers"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Employee-wise status */}
        <Card>
          <CardHeader>
            <CardTitle>Employee Reporting Status</CardTitle>
            <CardDescription>Today, employee by employee</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {stats.employeeStatuses.length > 0 ? (
                stats.employeeStatuses.map((e) => (
                  <div
                    key={e.userId}
                    className="flex items-center justify-between p-2.5 rounded-lg border border-slate-100 bg-slate-50"
                  >
                    <span className="text-sm text-slate-700 truncate">
                      {e.email}
                    </span>
                    {statusBadge(e.status)}
                  </div>
                ))
              ) : (
                <div className="text-center py-8 text-slate-400 text-sm">
                  No employees in scope
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Recent submissions */}
        <Card>
          <CardHeader>
            <CardTitle>Recent Submissions</CardTitle>
            <CardDescription>Latest daily reports from your team</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {stats.recentSubmissions.length > 0 ? (
                stats.recentSubmissions.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => setSelectedReportId(r.id)}
                    className="w-full flex items-center justify-between p-2.5 rounded-lg border border-slate-100 bg-slate-50 hover:bg-slate-100 text-left"
                  >
                    <span className="text-sm text-slate-700 truncate">
                      {r.employee}
                    </span>
                    {statusBadge(r.status)}
                  </button>
                ))
              ) : (
                <div className="text-center py-8 text-slate-400 text-sm">
                  No submissions today
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Blockers */}
        <Card>
          <CardHeader>
            <CardTitle>Reported Blockers</CardTitle>
            <CardDescription>Raised in today&apos;s reports</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {stats.blockedReports.length > 0 ? (
                stats.blockedReports.map((b) => (
                  <button
                    key={b.id}
                    onClick={() => setSelectedReportId(b.id)}
                    className="w-full p-2.5 rounded-lg border border-red-100 bg-red-50 text-left hover:bg-red-100"
                  >
                    <p className="text-xs font-medium text-red-700">
                      {b.employee}
                    </p>
                    <p className="text-sm text-red-800 line-clamp-2">
                      {b.blockers}
                    </p>
                  </button>
                ))
              ) : (
                <div className="text-center py-8 text-slate-400 text-sm">
                  No blockers reported
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Full reports table with filters */}
      <Card>
        <CardHeader>
          <CardTitle>All Daily Reports</CardTitle>
          <CardDescription>
            Filter and review daily reports from your team
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col md:flex-row gap-4 mb-4">
            <input
              value={employeeFilter}
              onChange={(e) => setEmployeeFilter(e.target.value)}
              placeholder="Filter by employee…"
              className="flex h-10 w-full md:w-64 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
            >
              <option value="">All statuses</option>
              <option value="DRAFT">Draft</option>
              <option value="SUBMITTED">Submitted</option>
              <option value="REVIEWED">Reviewed</option>
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="text-left px-4 py-3 text-xs font-medium text-slate-400 uppercase">Employee</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-slate-400 uppercase">Date</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-slate-400 uppercase">Status</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-slate-400 uppercase">Blockers</th>
                  <th className="text-right px-4 py-3 text-xs font-medium text-slate-400 uppercase">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredReports.length > 0 ? (
                  filteredReports.map((r) => (
                    <tr key={r.id} className="border-b border-slate-100 hover:bg-slate-50">
                      <td className="px-4 py-3 text-sm text-slate-900">
                        {r.user?.email}
                      </td>
                      <td className="px-4 py-3 text-sm text-slate-900">
                        {new Date(r.reportDate).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3">{statusBadge(r.status)}</td>
                      <td className="px-4 py-3 text-sm text-slate-500 max-w-[220px] truncate">
                        {r.blockers || "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setSelectedReportId(r.id)}
                        >
                          <FileText className="h-3 w-3 mr-1" /> View
                        </Button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="px-4 py-4 text-center text-slate-400 text-sm">
                      No reports found
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <ReportDetailsModal
        reportId={selectedReportId}
        open={!!selectedReportId}
        onClose={() => {
          setSelectedReportId(null);
          if (searchParams.get("report")) {
            const next = new URLSearchParams(searchParams);
            next.delete("report");
            setSearchParams(next, { replace: true });
          }
        }}
        onReviewed={load}
      />
    </div>
  );
}

function StatCard({
  title,
  value,
  icon: Icon,
  color = "blue",
}: {
  title: string;
  value: number | string;
  icon: React.ElementType;
  color?: string;
}) {
  const colorClasses: Record<string, string> = {
    blue: "bg-blue-50 text-blue-600 border-blue-200",
    green: "bg-green-50 text-green-600 border-green-200",
    red: "bg-red-50 text-red-600 border-red-200",
    amber: "bg-amber-50 text-amber-600 border-amber-200",
  };

  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <div>
          <CardTitle className="text-sm font-medium text-slate-500">{title}</CardTitle>
          <div className="text-2xl font-bold text-slate-900">{value}</div>
        </div>
        <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${colorClasses[color]}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </Card>
  );
}

function SummaryCard({
  title,
  value,
  icon: Icon,
  hint,
}: {
  title: string;
  value: number;
  icon: React.ElementType;
  hint: string;
}) {
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <div>
          <CardTitle className="text-sm font-medium text-slate-500">{title}</CardTitle>
          <div className="text-2xl font-bold text-slate-900">{value}</div>
          <p className="text-xs text-slate-400 mt-1">{hint}</p>
        </div>
        <div className="w-10 h-10 rounded-lg flex items-center justify-center bg-slate-50 text-slate-600 border border-slate-200">
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </Card>
  );
}

function ManagerDashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-bold text-slate-900 animate-pulse">Team Reports</h1>
        <p className="text-slate-500 animate-pulse">Loading reporting data…</p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="p-5 rounded-xl border border-slate-200 bg-white">
            <div className="h-4 w-24 bg-slate-200 rounded animate-pulse" />
            <div className="mt-4 h-8 w-32 bg-slate-200 rounded animate-pulse" />
          </div>
        ))}
      </div>
    </div>
  );
}

function DashboardError({ error }: { error: string }) {
  return (
    <div className="flex flex-col items-center justify-center min-h-[300px]">
      <AlertCircle className="h-12 w-12 text-red-500 mb-4" />
      <h2 className="text-lg font-medium text-slate-900">Failed to load reports</h2>
      <p className="text-sm text-slate-500 text-center max-w-md">{error}</p>
    </div>
  );
}

function DashboardEmpty() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[300px]">
      <FileText className="h-12 w-12 text-slate-300 mb-4" />
      <h2 className="text-lg font-medium text-slate-900">No data available</h2>
      <p className="text-sm text-slate-500 text-center">
        Reporting data could not be loaded.
      </p>
    </div>
  );
}
