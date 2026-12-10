import { useEffect, useState } from "react";
import {
  dailyReportsApi,
  usersApi,
  CurrentUser,
  DailyReport,
  DailyReportFilters,
} from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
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
import { FileText, Search, Download, ChevronLeft, ChevronRight } from "lucide-react";
import { Role } from "@erp/shared";

interface FilterForm {
  userId: string;
  subAdminId: string;
  status: string;
  startDate: string;
  endDate: string;
  search: string;
}

const emptyFilters: FilterForm = {
  userId: "",
  subAdminId: "",
  status: "",
  startDate: "",
  endDate: "",
  search: "",
};

const PAGE_SIZE = 20;

function statusBadge(status: string) {
  switch (status) {
    case "SUBMITTED":
      return <Badge variant="info">Submitted</Badge>;
    case "REVIEWED":
      return <Badge variant="success">Reviewed</Badge>;
    case "DRAFT":
      return <Badge variant="warning">Draft</Badge>;
    default:
      return <Badge variant="outline">{status}</Badge>;
  }
}

export default function ReportsHistoryPage() {
  const { user, hasRole } = useAuth();
  const [reports, setReports] = useState<DailyReport[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const [employees, setEmployees] = useState<CurrentUser[]>([]);
  const [subAdmins, setSubAdmins] = useState<CurrentUser[]>([]);

  const [form, setForm] = useState<FilterForm>(emptyFilters);
  const [applied, setApplied] = useState<FilterForm>(emptyFilters);

  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);

  // Filter options
  useEffect(() => {
    let mounted = true;
    usersApi
      .list({ role: Role.EMPLOYEE, limit: 100 })
      .then((res) => {
        if (mounted) setEmployees(res.users);
      })
      .catch(() => {});
    if (user?.role === Role.ADMIN) {
      usersApi
        .list({ role: Role.SUB_ADMIN, limit: 100 })
        .then((res) => {
          if (mounted) setSubAdmins(res.users);
        })
        .catch(() => {});
    }
    return () => {
      mounted = false;
    };
  }, [user?.role]);

  // Report history (server-side filters + pagination)
  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setError(null);

    const query: DailyReportFilters = { page, limit: PAGE_SIZE };
    if (applied.userId) query.userId = applied.userId;
    if (applied.subAdminId) query.subAdminId = applied.subAdminId;
    if (applied.status) query.status = applied.status;
    if (applied.startDate) query.startDate = applied.startDate;
    if (applied.endDate) query.endDate = applied.endDate;
    if (applied.search) query.search = applied.search;

    dailyReportsApi
      .list(query)
      .then((res) => {
        if (!mounted) return;
        setReports(res.reports);
        setTotal(res.total);
      })
      .catch((err: any) => {
        if (mounted) setError(err?.message || "Failed to load report history");
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [applied, page]);

  const applyFilters = () => {
    setPage(1);
    setApplied(form);
  };

  const clearFilters = () => {
    setForm(emptyFilters);
    setApplied(emptyFilters);
    setPage(1);
  };

  const setField = (key: keyof FilterForm, value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const handleExport = async () => {
    setExporting(true);
    try {
      const query: DailyReportFilters = {};
      if (applied.userId) query.userId = applied.userId;
      if (applied.subAdminId) query.subAdminId = applied.subAdminId;
      if (applied.status) query.status = applied.status;
      if (applied.startDate) query.startDate = applied.startDate;
      if (applied.endDate) query.endDate = applied.endDate;
      if (applied.search) query.search = applied.search;

      const res = await dailyReportsApi.export(query);
      const blob = new Blob([res.data], { type: "text/csv;charset=utf-8;" });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.setAttribute("href", url);
      link.setAttribute("download", res.filename);
      link.style.visibility = "hidden";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => window.URL.revokeObjectURL(url), 1000);
    } catch (err: any) {
      alert(`Export failed: ${err?.message || "Unknown error"}`);
    } finally {
      setExporting(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  if (error && reports.length === 0) return <HistoryError error={error} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Reporting History</h1>
          <p className="text-slate-500">Browse and export daily work reports.</p>
        </div>
        <Button
          onClick={handleExport}
          disabled={exporting}
          className="flex items-center gap-2"
        >
          <Download className="h-4 w-4" />
          {exporting ? "Exporting..." : "Export CSV"}
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Filters</CardTitle>
          <CardDescription>
            Narrow the history by employee, date, status or text.
          </CardDescription>
        </CardHeader>
        <CardContent className="pb-4">
          <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-4">
            <div className="space-y-2">
              <label className="text-xs font-medium text-slate-500 uppercase">
                Employee
              </label>
              <select
                value={form.userId}
                onChange={(e) => setField("userId", e.target.value)}
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
              >
                <option value="">All employees</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.email}
                  </option>
                ))}
              </select>
            </div>

            {hasRole(Role.ADMIN) && (
              <div className="space-y-2">
                <label className="text-xs font-medium text-slate-500 uppercase">
                  Sub-Admin
                </label>
                <select
                  value={form.subAdminId}
                  onChange={(e) => setField("subAdminId", e.target.value)}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  <option value="">All sub-admins</option>
                  {subAdmins.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.email}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-2">
              <label className="text-xs font-medium text-slate-500 uppercase">
                Status
              </label>
              <select
                value={form.status}
                onChange={(e) => setField("status", e.target.value)}
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
              >
                <option value="">All statuses</option>
                <option value="DRAFT">Draft</option>
                <option value="SUBMITTED">Submitted</option>
                <option value="REVIEWED">Reviewed</option>
              </select>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-slate-500 uppercase">
                From
              </label>
              <input
                type="date"
                value={form.startDate}
                onChange={(e) => setField("startDate", e.target.value)}
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-slate-500 uppercase">
                To
              </label>
              <input
                type="date"
                value={form.endDate}
                onChange={(e) => setField("endDate", e.target.value)}
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
            </div>

            <div className="space-y-2 md:col-span-2">
              <label className="text-xs font-medium text-slate-500 uppercase">
                Search
              </label>
              <div className="relative">
                <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  value={form.search}
                  onChange={(e) => setField("search", e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") applyFilters();
                  }}
                  placeholder="Employee email, tasks, blockers…"
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>
            </div>
          </div>

          <div className="flex gap-2 mt-4">
            <Button onClick={applyFilters}>Apply filters</Button>
            <Button variant="outline" onClick={clearFilters}>
              Clear
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Report History</CardTitle>
          <CardDescription>{total} report(s) found</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="text-left px-4 py-3 text-xs font-medium text-slate-400 uppercase">Employee</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-slate-400 uppercase">Date</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-slate-400 uppercase">Status</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-slate-400 uppercase">Summary</th>
                  <th className="text-right px-4 py-3 text-xs font-medium text-slate-400 uppercase">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400 text-sm">
                      Loading reports…
                    </td>
                  </tr>
                ) : reports.length > 0 ? (
                  reports.map((r) => (
                    <tr key={r.id} className="border-b border-slate-100 hover:bg-slate-50">
                      <td className="px-4 py-3 text-sm text-slate-900">
                        {r.user?.email}
                      </td>
                      <td className="px-4 py-3 text-sm text-slate-900">
                        {new Date(r.reportDate).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3">{statusBadge(r.status)}</td>
                      <td className="px-4 py-3 text-sm text-slate-500 max-w-[300px] truncate">
                        {r.tasksWorkedOn || r.completedWork || "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-xs"
                          onClick={() => setSelectedReportId(r.id)}
                        >
                          <FileText className="h-3 w-3 mr-1" /> View
                        </Button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400 text-sm">
                      No reports found matching your filters
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col md:flex-row items-center justify-between gap-3 mt-4">
            <p className="text-xs text-slate-500">
              Page {page} of {totalPages}
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-4 w-4" /> Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages || loading}
                onClick={() => setPage((p) => p + 1)}
              >
                Next <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <ReportDetailsModal
        reportId={selectedReportId}
        open={!!selectedReportId}
        onClose={() => setSelectedReportId(null)}
        onReviewed={() => setApplied((prev) => ({ ...prev }))}
      />
    </div>
  );
}

function HistoryError({ error }: { error: string }) {
  return (
    <div className="flex flex-col items-center justify-center min-h-[300px]">
      <Search className="h-12 w-12 text-red-500 mb-4" />
      <h2 className="text-lg font-medium text-slate-900">Failed to load history</h2>
      <p className="text-sm text-slate-500 text-center max-w-md">{error}</p>
    </div>
  );
}
