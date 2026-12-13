import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { dashboardApi } from "@/lib/api";
import { Breadcrumb } from "@/components/dashboard/Breadcrumb";
import { StatCard } from "@/components/dashboard/StatCard";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  Users,
  Clock,
  CheckCircle2,
  AlertCircle,
  Calendar,
  LayoutDashboard,
} from "lucide-react";

export default function SubAdminDashboard() {
  const navigate = useNavigate();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    dashboardApi
      .subAdmin()
      .then((res) => {
        if (!mounted) return;
        setData(res);
      })
      .catch((err: any) => {
        setError(err?.message || "Failed to load team dashboard data");
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  if (loading) return <SubAdminDashboardSkeleton />;
  if (error) return <DashboardError error={error} />;
  if (!data) return <DashboardEmpty />;

  const stats = data.teamTaskStatistics || {
    total: 0,
    pending: 0,
    inProgress: 0,
    completed: 0,
    blocked: 0,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Team Dashboard</h1>
          <p className="text-slate-500">
            Overview of your assigned employees&rsquo; tasks and daily reports.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => navigate("/tasks")}>
            Team Tasks
          </Button>
          <Button variant="outline" size="sm" onClick={() => navigate("/calendar")}>
            Calendar
          </Button>
          <Button size="sm" onClick={() => navigate("/daily-reports/manager")}>
            Review Reports
          </Button>
        </div>
      </div>

      <Breadcrumb />

      {/* Primary stats */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Assigned Employees"
          value={data.assignedEmployeeCount}
          Icon={Users}
          trend="neutral"
          to="/team"
          color="blue"
        />
        <StatCard
          title="Pending Tasks"
          value={stats.pending}
          Icon={Clock}
          trend="neutral"
          color="amber"
        />
        <StatCard
          title="Completed Tasks"
          value={stats.completed}
          Icon={CheckCircle2}
          trend="up"
          color="green"
        />
        <StatCard
          title="Blocked Tasks"
          value={stats.blocked}
          Icon={AlertCircle}
          trend="down"
          color="red"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Team task distribution */}
        <Card>
          <CardHeader>
            <CardTitle>Team Task Distribution</CardTitle>
            <CardDescription>
              Tasks across your team by status
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[
                    { name: "Pending", value: stats.pending },
                    { name: "In Progress", value: stats.inProgress },
                    { name: "Completed", value: stats.completed },
                    { name: "Blocked", value: stats.blocked },
                  ]}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" />
                  <YAxis />
                  <Tooltip />
                  <Bar dataKey="value" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* Daily reports status */}
        <Card>
          <CardHeader>
            <CardTitle>Daily Reports</CardTitle>
            <CardDescription>
              Submitted vs pending reports from your team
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

        {/* Team calendar placeholder */}
        <Card>
          <CardHeader>
            <CardTitle>Team Calendar</CardTitle>
            <CardDescription>
              Upcoming deadlines and report due dates
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-64 flex items-center justify-center">
              <div className="text-center">
                <Calendar className="h-12 w-12 text-slate-300 mx-auto mb-2" />
                <p className="text-xs text-slate-500">Team calendar view</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Employee-wise progress */}
        <Card>
          <CardHeader>
            <CardTitle>Team Member Progress</CardTitle>
            <CardDescription>
              Progress of each employee on your team
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {data.employeeProgress.length > 0 ? (
                data.employeeProgress.map((emp: any) => (
                  <div key={emp.id} className="p-3 rounded-lg border border-slate-200 bg-slate-50">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-full bg-blue-100 flex items-center justify-center text-xs font-medium text-blue-600">
                          {emp.name.charAt(0).toUpperCase()}
                        </div>
                        <span className="text-sm font-medium text-slate-900">{emp.name}</span>
                      </div>
                      <Badge variant="outline">
                        {emp.tasksAssigned} tasks
                      </Badge>
                    </div>
                    <div className="w-full bg-slate-200 rounded-full h-2">
                      <div
                        className="bg-primary-600 h-2 rounded-full"
                        style={{
                          width: `${
                            emp.tasksAssigned > 0
                              ? Math.min(
                                  Math.round(
                                    (emp.reportsSubmitted /
                                      Math.max(emp.tasksAssigned, 1)) *
                                    100,
                                  ),
                                  100,
                                )
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                    <div className="flex justify-between mt-1 text-xs text-slate-500">
                      <span>{emp.tasksAssigned} tasks assigned</span>
                      <span>{emp.reportsSubmitted} reports submitted</span>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-8 text-slate-400 text-sm">
                  No team members found
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Upcoming deadlines */}
        <Card>
          <CardHeader>
            <CardTitle>Upcoming Deadlines</CardTitle>
            <CardDescription>
              Tasks due soon across your team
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

      {/* Team Projects, Subtasks & Workload */}
      {(data.projectStats || data.workloadOverview) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {data.projectStats ? (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Team Projects & Subtasks</CardTitle>
                  <CardDescription>
                    {data.projectStats.total} projects · {data.subtaskStats?.completed ?? 0}/{data.subtaskStats?.total ?? 0} subtasks done · {data.overdueTasks ?? 0} overdue
                  </CardDescription>
                </div>
                <Link to="/projects" className="text-xs font-medium text-primary-600 hover:underline">
                  View projects
                </Link>
              </CardHeader>
              <CardContent className="grid grid-cols-3 gap-2 text-center text-xs">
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
                  <CardTitle>Team Workload</CardTitle>
                  <CardDescription>
                    {data.workloadOverview.summary?.totalEmployees ?? 0} team members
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

function SubAdminDashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-bold text-slate-900 animate-pulse">Team Dashboard</h1>
        <p className="text-slate-500 animate-pulse">Loading team data&hellip;</p>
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
