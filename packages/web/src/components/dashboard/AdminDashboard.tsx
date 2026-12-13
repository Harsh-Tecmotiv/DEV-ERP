import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { dashboardApi } from "@/lib/api";
import { Breadcrumb } from "@/components/dashboard/Breadcrumb";
import { StatCard } from "@/components/dashboard/StatCard";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import {
  Users,
  ShieldAlert,
  Clock,
  CheckCircle2,
  AlertCircle,
  LayoutDashboard,
} from "lucide-react";

export default function AdminDashboard() {
  const navigate = useNavigate();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    dashboardApi
      .admin()
      .then((res) => {
        if (!mounted) return;
        setData(res);
      })
      .catch((err: any) => {
        setError(err?.message || "Failed to load admin dashboard data");
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  if (loading) return <AdminDashboardSkeleton />;
  if (error) return <DashboardError error={error} />;
  if (!data) return <DashboardEmpty />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Organization Dashboard</h1>
          <p className="text-slate-500">
            Organization-wide overview of employees, tasks, and daily reports.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => navigate("/tasks")}>
            Manage Tasks
          </Button>
          <Button variant="outline" size="sm" onClick={() => navigate("/users")}>
            Manage Users
          </Button>
          <Button size="sm" onClick={() => navigate("/reports")}>
            Reports & Exports
          </Button>
        </div>
      </div>

      <Breadcrumb />

      {/* Primary stats */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Total Employees"
          value={data.totalEmployees}
          Icon={Users}
          trend="neutral"
          color="blue"
          to="/users"
        />
        <StatCard
          title="Sub-Admins"
          value={data.totalSubAdmins}
          Icon={ShieldAlert}
          trend="neutral"
          color="blue"
          to="/users"
        />
        <StatCard
          title="Active Employees"
          value={data.activeEmployees}
          Icon={CheckCircle2}
          trend="neutral"
          color="green"
          to="/users"
        />
        <StatCard
          title="Pending Tasks"
          value={data.pendingTasks}
          Icon={Clock}
          to="/tasks"
          trend="neutral"
          color="amber"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Task distribution chart */}
        <Card>
          <CardHeader>
            <CardTitle>Task Distribution</CardTitle>
            <CardDescription>
              Tasks by status across the organization
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[
                    { name: "Pending", value: data.pendingTasks },
                    { name: "In Progress", value: data.inProgressTasks },
                    { name: "Completed", value: data.completedTasks },
                    { name: "Blocked", value: data.blockedTasks },
                  ]}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" />
                  <YAxis />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="value" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* Daily reports trend */}
        <Card>
          <CardHeader>
            <CardTitle>Daily Reports</CardTitle>
            <CardDescription>
              Submitted vs pending reports
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[
                    { name: "Submitted", value: data.dailyReportsSubmitted },
                    { name: "Pending (Draft)", value: data.dailyReportsPending },
                  ]}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" />
                  <YAxis />
                  <Tooltip />
                  <Bar dataKey="value" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* Upcoming deadlines */}
        <Card>
          <CardHeader>
            <CardTitle>Upcoming Deadlines</CardTitle>
            <CardDescription>
              Tasks due in the next 7 days
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {data.upcomingDeadlines.length > 0 ? (
                data.upcomingDeadlines.map((item: any) => (
                  <div key={item.id} className="flex items-center justify-between p-3 rounded-lg border border-slate-100 bg-slate-50">
                    <div className="flex items-center gap-3">
                      <Clock className="h-4 w-4 text-slate-400" />
                      <div>
                        <div className="text-sm font-medium text-slate-900">{item.title}</div>
                        <div className="text-xs text-slate-500">{item.assignee}</div>
                      </div>
                    </div>
                    <div className="text-xs text-slate-500">
                      {new Date(item.dueDate).toLocaleDateString()}
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-8 text-slate-400 text-sm">
                  No upcoming deadlines
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Employee-wise progress */}
        <Card>
          <CardHeader>
            <CardTitle>Employee Progress</CardTitle>
            <CardDescription>
              Task completion by employee
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200">
                    <th className="text-left px-4 py-3 text-xs font-medium text-slate-400 uppercase">Employee</th>
                    <th className="text-right px-4 py-3 text-xs font-medium text-slate-400 uppercase">Tasks</th>
                    <th className="text-right px-4 py-3 text-xs font-medium text-slate-400 uppercase">Reports</th>
                    <th className="text-right px-4 py-3 text-xs font-medium text-slate-400 uppercase">Progress</th>
                  </tr>
                </thead>
                <tbody>
                  {data.employeeProgress.length > 0 ? (
                    data.employeeProgress.map((emp: any) => {
                      const progress = emp.tasksAssigned > 0 ? Math.round((emp.reportsSubmitted / Math.max(emp.tasksAssigned, 1)) * 100) : 0;
                      return (
                        <tr key={emp.id} className="border-b border-slate-100 hover:bg-slate-50">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <div className="w-6 h-6 rounded-full bg-blue-100 flex items-center justify-center text-xs font-medium text-blue-600">
                                {emp.name.charAt(0).toUpperCase()}
                              </div>
                              <span className="text-sm text-slate-900">{emp.name}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right text-sm text-slate-900">
                            {emp.tasksAssigned}
                          </td>
                          <td className="px-4 py-3 text-right text-sm text-slate-900">
                            {emp.reportsSubmitted}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="w-full bg-slate-200 rounded-full h-2">
                              <div
                                className="bg-primary-600 h-2 rounded-full"
                                style={{ width: `${Math.min(progress, 100)}%` }}
                              />
                            </div>
                            <span className="text-xs text-slate-500">{progress}%</span>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={4} className="px-4 py-4 text-center text-slate-400 text-sm">
                        No employee data available
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {/* Critical notifications */}
        <Card>
          <CardHeader>
            <CardTitle>Critical Notifications</CardTitle>
            <CardDescription>
              Items requiring your attention
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {data.criticalNotifications && data.criticalNotifications.length > 0 ? (
                data.criticalNotifications.map((notif: any) => (
                  <div key={notif.id} className="flex items-start gap-3 p-3 rounded-lg border border-red-100 bg-red-50">
                    <AlertCircle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-sm font-medium text-slate-900">{notif.title || "Alert"}</div>
                      <div className="text-xs text-slate-500">{notif.message || ""}</div>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-8 text-slate-400 text-sm">
                  <CheckCircle2 className="mx-auto h-6 w-6 mb-2 text-green-400" />
                  No critical notifications
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Projects & Workload Overview */}
      {(data.projectStats || data.workloadOverview) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {data.projectStats ? (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Projects Overview</CardTitle>
                  <CardDescription>
                    {data.projectStats.total} total · {data.overdueTasks ?? 0} overdue tasks
                  </CardDescription>
                </div>
                <Link to="/projects" className="text-xs font-medium text-primary-600 hover:underline">
                  View projects
                </Link>
              </CardHeader>
              <CardContent className="grid grid-cols-4 gap-2 text-center text-xs">
                <div className="rounded-lg bg-slate-50 p-2.5">
                  <div className="text-lg font-bold text-slate-900">{data.projectStats.planning ?? 0}</div>
                  <div className="text-slate-500">Planning</div>
                </div>
                <div className="rounded-lg bg-blue-50 p-2.5">
                  <div className="text-lg font-bold text-blue-700">{data.projectStats.active ?? 0}</div>
                  <div className="text-blue-600">Active</div>
                </div>
                <div className="rounded-lg bg-amber-50 p-2.5">
                  <div className="text-lg font-bold text-amber-700">{data.projectStats.onHold ?? 0}</div>
                  <div className="text-amber-600">On Hold</div>
                </div>
                <div className="rounded-lg bg-emerald-50 p-2.5">
                  <div className="text-lg font-bold text-emerald-700">{data.projectStats.completed ?? 0}</div>
                  <div className="text-emerald-600">Completed</div>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {data.workloadOverview ? (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Workload Overview</CardTitle>
                  <CardDescription>
                    {data.workloadOverview.summary?.totalEmployees ?? 0} active employees
                  </CardDescription>
                </div>
                <Link to="/workload" className="text-xs font-medium text-primary-600 hover:underline">
                  Open workload
                </Link>
              </CardHeader>
              <CardContent className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-lg bg-emerald-50 p-2.5">
                  <div className="text-lg font-bold text-emerald-700">
                    {data.workloadOverview.summary?.normalCount ?? 0}
                  </div>
                  <div className="text-emerald-600">Normal</div>
                </div>
                <div className="rounded-lg bg-amber-50 p-2.5">
                  <div className="text-lg font-bold text-amber-700">
                    {data.workloadOverview.summary?.highCount ?? 0}
                  </div>
                  <div className="text-amber-600">High</div>
                </div>
                <div className="rounded-lg bg-red-50 p-2.5">
                  <div className="text-lg font-bold text-red-700">
                    {data.workloadOverview.summary?.overloadedCount ?? 0}
                  </div>
                  <div className="text-red-600">Overloaded</div>
                </div>
              </CardContent>
            </Card>
          ) : null}
        </div>
      )}
    </div>
  );
}

function AdminDashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-bold text-slate-900 animate-pulse">Organization Dashboard</h1>
        <p className="text-slate-500 animate-pulse">Loading organization-wide overview&hellip;</p>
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
      <h2 className="text-lg font-medium text-slate-900">Failed to load dashboard</h2>
      <p className="text-sm text-slate-500 text-center max-w-md">{error}</p>
    </div>
  );
}

function DashboardEmpty() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[300px]">
      <LayoutDashboard className="h-12 w-12 text-slate-300 mb-4" />
      <h2 className="text-lg font-medium text-slate-900">No data available</h2>
      <p className="text-sm text-slate-500 text-center">
        Dashboard data could not be loaded.
      </p>
    </div>
  );
}
