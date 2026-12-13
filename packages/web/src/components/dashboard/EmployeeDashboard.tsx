import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { dashboardApi } from "@/lib/api";
import { Breadcrumb } from "@/components/dashboard/Breadcrumb";
import { StatCard } from "@/components/dashboard/StatCard";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LayoutDashboard, Clock, CheckCircle2, AlertCircle, FileText, Bell } from "lucide-react";

export default function EmployeeDashboard() {
  const navigate = useNavigate();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    dashboardApi
      .employee()
      .then((res) => {
        if (!mounted) return;
        setData(res);
      })
      .catch((err: any) => {
        setError(err?.message || "Failed to load your dashboard data");
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  if (loading) return <EmployeeDashboardSkeleton />;
  if (error) return <DashboardError error={error} />;
  if (!data) return <DashboardEmpty />;

  const status = data.dailyReportSubmissionStatus || { submitted: 0, draft: 0 };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Workspace</h1>
          <p className="text-slate-500">
            Your assigned tasks, daily reports, and upcoming deadlines.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => navigate("/tasks")}>
            My Tasks
          </Button>
          <Button variant="outline" size="sm" onClick={() => navigate("/calendar")}>
            Calendar
          </Button>
          <Button variant="default" size="sm" onClick={() => navigate("/daily-report")}>
            Submit Daily Report
          </Button>
        </div>
      </div>

      <Breadcrumb />

      {/* Primary stats */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="My Tasks"
          value={data.myTasks}
          Icon={LayoutDashboard}
          trend="neutral"
          color="blue"
          to="/tasks"
        />
        <StatCard
          title="Today&rsquo;s Priorities"
          value={data.todaysPriorities.length}
          Icon={Clock}
          trend="neutral"
          color="amber"
          to="/tasks"
        />
        <StatCard
          title="Pending Tasks"
          value={data.pendingTasks}
          Icon={Clock}
          trend="neutral"
          color="amber"
          to="/tasks"
        />
        <StatCard
          title="Completed Tasks"
          value={data.completedTasks}
          Icon={CheckCircle2}
          trend="up"
          color="green"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Today's priorities */}
        <Card>
          <CardHeader>
            <CardTitle>Today&rsquo;s Priorities</CardTitle>
            <CardDescription>
              Tasks due today that need your attention
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {data.todaysPriorities.length > 0 ? (
                data.todaysPriorities.map((task: any) => (
                  <div key={task.id} className="flex items-center justify-between p-3 rounded-lg border border-slate-100 bg-slate-50">
                    <div className="flex items-center gap-3 flex-1">
                      <Clock className="h-4 w-4 text-slate-400" />
                      <div className="text-sm text-slate-900">{task.title}</div>
                    </div>
                    <Badge variant="outline">
                      {task.status.charAt(0).toUpperCase() + task.status.slice(1).toLowerCase()}
                    </Badge>
                  </div>
                ))
              ) : (
                <div className="text-center py-8 text-slate-400 text-sm">
                  No tasks due today
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Daily report status */}
        <Card>
          <CardHeader>
            <CardTitle>Daily Report Status</CardTitle>
            <CardDescription>
              Your daily work update submission status
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col items-center justify-center text-center py-8">
            <FileText className="h-12 w-12 text-slate-300 mb-3" />
            <div className="text-2xl font-bold text-slate-900 mb-1">
              {status.submitted} submitted
            </div>
            <p className="text-sm text-slate-500 mb-4">
              {status.draft} draft report(s) pending submission
            </p>
            <div className="w-full bg-slate-200 rounded-full h-2">
              <div
                className="bg-primary-600 h-2 rounded-full"
                style={{
                  width: `${
                    status.submitted + status.draft > 0
                      ? Math.round(
                          (status.submitted / (status.submitted + status.draft)) *
                            100,
                        )
                      : 0
                  }%`,
                }}
              />
            </div>
            <div className="flex justify-between mt-2 text-xs text-slate-500 w-full">
              <span>Submission rate</span>
              <span>
                {status.submitted + status.draft > 0
                  ? Math.round(
                      (status.submitted / (status.submitted + status.draft)) *
                        100,
                    ) + "%"
                  : "0%"}
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Upcoming deadlines */}
        <Card>
          <CardHeader>
            <CardTitle>Upcoming Deadlines</CardTitle>
            <CardDescription>
              Your tasks due in the next 7 days
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {data.upcomingDeadlines.length > 0 ? (
                data.upcomingDeadlines.map((task: any) => (
                  <div key={task.id} className="flex items-center justify-between p-3 rounded-lg border border-slate-100 bg-slate-50">
                    <div className="flex items-center gap-3 flex-1">
                      <AlertCircle className="h-4 w-4 text-amber-500" />
                      <div className="text-sm text-slate-900">{task.title}</div>
                    </div>
                    <div className="text-xs text-slate-500">
                      {new Date(task.dueDate).toLocaleDateString()}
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

        {/* Recent notifications */}
        <Card>
          <CardHeader>
            <CardTitle>Recent Notifications</CardTitle>
            <CardDescription>
              Your recent activity and alerts
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {data.recentNotifications.length > 0 ? (
                data.recentNotifications.map((notif: any) => (
                  <div key={notif.id} className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 bg-white">
                    <Bell className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
                    <div className="flex-1">
                      <div className="text-sm font-medium text-slate-900">
                        {notif.title || "Notification"}
                      </div>
                      <div className="text-xs text-slate-500">
                        {notif.message || ""}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-1">
                        {new Date(notif.createdAt).toLocaleDateString()}
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-8 text-slate-400 text-sm">
                  No recent notifications
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* My Active Projects & Subtasks */}
      {(data.myProjects?.length > 0 || data.mySubtasks?.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>My Active Projects</CardTitle>
                <CardDescription>Projects you are participating in</CardDescription>
              </div>
              <Link to="/projects" className="text-xs font-medium text-primary-600 hover:underline">
                All projects
              </Link>
            </CardHeader>
            <CardContent className="space-y-2">
              {data.myProjects?.length > 0 ? (
                data.myProjects.map((p: any) => (
                  <Link
                    key={p.id}
                    to={`/projects/${p.id}`}
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-3 hover:bg-slate-100"
                  >
                    <div className="min-w-0">
                      <span className="font-mono text-[11px] text-slate-400">{p.projectIdentifier}</span>
                      <div className="truncate text-sm font-medium text-slate-900">{p.name}</div>
                    </div>
                    <Badge variant="outline">{p.status}</Badge>
                  </Link>
                ))
              ) : (
                <p className="py-4 text-center text-sm text-slate-400">No active projects</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>My Assigned Subtasks</CardTitle>
              <CardDescription>Open subtasks assigned to you</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {data.mySubtasks?.length > 0 ? (
                data.mySubtasks.map((s: any) => (
                  <Link
                    key={s.id}
                    to={`/tasks/${s.taskId}`}
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-3 hover:bg-slate-100"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] text-slate-400">
                        {s.subtaskIdentifier} · {s.taskTitle}
                      </div>
                      <div className="truncate text-sm font-medium text-slate-900">{s.title}</div>
                    </div>
                    <Badge variant="outline">{s.status}</Badge>
                  </Link>
                ))
              ) : (
                <p className="py-4 text-center text-sm text-slate-400">No open subtasks</p>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

function EmployeeDashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-bold text-slate-900 animate-pulse">My Workspace</h1>
        <p className="text-slate-500 animate-pulse">Loading your data&hellip;</p>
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
