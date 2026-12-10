import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { tasksApi } from "@/lib/api";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TaskBoard } from "@/components/tasks/TaskBoard";
import {
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  AlertCircle,
  LayoutGrid,
  List,
} from "lucide-react";

const PAGE_SIZE = 20;
const BOARD_LIMIT = 100;

function statusBadge(status: string) {
  switch (status) {
    case "COMPLETED":
      return <Badge variant="success">Completed</Badge>;
    case "IN_PROGRESS":
      return <Badge variant="info">In progress</Badge>;
    case "BLOCKED":
      return <Badge variant="destructive">Blocked</Badge>;
    default:
      return <Badge variant="outline">To do</Badge>;
  }
}

export default function TasksPage() {
  const [tasks, setTasks] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [priority, setPriority] = useState("");
  const [view, setView] = useState<"board" | "table">("board");
  const [movingId, setMovingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await tasksApi.list({
        page: view === "board" ? 1 : page,
        limit: view === "board" ? BOARD_LIMIT : PAGE_SIZE,
        status: status || undefined,
        priority: priority || undefined,
      });
      setTasks(res.tasks);
      setTotal(res.total);
    } catch (err: any) {
      setError(err?.message || "Failed to load tasks");
    } finally {
      setLoading(false);
    }
  }, [page, status, priority, view]);

  useEffect(() => {
    void load();
  }, [load]);

  const moveTask = async (taskId: string, newStatus: string) => {
    setMovingId(taskId);
    setError(null);
    try {
      await tasksApi.updateStatus(taskId, newStatus);
      await load();
    } catch (err: any) {
      setError(err?.message || "Could not move the task");
    } finally {
      setMovingId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Tasks</h1>
          <p className="text-slate-500">
            Tasks you can see, based on your role.
          </p>
        </div>
        <div className="flex rounded-lg border border-line bg-white p-1">
          <button
            type="button"
            onClick={() => setView("board")}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              view === "board"
                ? "bg-primary-600 text-white"
                : "text-ink-500 hover:bg-slate-100"
            }`}
          >
            <LayoutGrid className="h-4 w-4" /> Board
          </button>
          <button
            type="button"
            onClick={() => setView("table")}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              view === "table"
                ? "bg-primary-600 text-white"
                : "text-ink-500 hover:bg-slate-100"
            }`}
          >
            <List className="h-4 w-4" /> Table
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
        >
          <option value="">All statuses</option>
          <option value="TODO">To do</option>
          <option value="IN_PROGRESS">In progress</option>
          <option value="BLOCKED">Blocked</option>
          <option value="COMPLETED">Completed</option>
        </select>
        <select
          value={priority}
          onChange={(e) => {
            setPriority(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
        >
          <option value="">All priorities</option>
          <option value="LOW">Low</option>
          <option value="MEDIUM">Medium</option>
          <option value="HIGH">High</option>
          <option value="CRITICAL">Critical</option>
        </select>
        <span className="text-xs text-ink-400 sm:ml-auto">
          {total} task(s)
        </span>
      </div>

      {error ? (
        <div className="flex items-center gap-2 rounded-lg border border-red-100 bg-red-50/50 px-3 py-2 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
          <button
            onClick={() => void load()}
            className="ml-auto text-xs font-medium underline"
          >
            Retry
          </button>
        </div>
      ) : null}

      {view === "board" ? (
        loading ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-64 animate-pulse rounded-xl border border-slate-100 bg-slate-50"
              />
            ))}
          </div>
        ) : (
          <TaskBoard tasks={tasks} movingId={movingId} onMove={moveTask} />
        )
      ) : (
        <Card>
          <CardHeader className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <CardTitle>Task List</CardTitle>
              <CardDescription>{total} task(s)</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="py-10 text-center text-sm text-slate-400">
                Loading tasks…
              </div>
            ) : tasks.length === 0 ? (
              <div className="py-12 text-center">
                <ClipboardList className="mx-auto mb-3 h-10 w-10 text-slate-300" />
                <p className="text-sm text-slate-400">No tasks found</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200">
                      <th className="px-4 py-3 text-left text-xs font-medium uppercase text-slate-400">
                        Task
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium uppercase text-slate-400">
                        Status
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium uppercase text-slate-400">
                        Priority
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium uppercase text-slate-400">
                        Assignee
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium uppercase text-slate-400">
                        Due
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {tasks.map((task) => (
                      <tr
                        key={task.id}
                        className="border-b border-slate-100 hover:bg-slate-50"
                      >
                        <td className="px-4 py-3">
                          <Link
                            to={`/tasks/${task.id}`}
                            className="font-medium text-slate-900 hover:text-primary-600"
                          >
                            {task.title}
                          </Link>
                          <div className="font-mono text-xs text-slate-400">
                            {task.taskIdentifier}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {statusBadge(task.status)}
                        </td>
                        <td className="px-4 py-3 text-sm text-slate-600">
                          {task.priority}
                        </td>
                        <td className="px-4 py-3 text-sm text-slate-600">
                          {task.assignee?.email}
                        </td>
                        <td className="px-4 py-3 text-sm text-slate-500">
                          {task.dueDate
                            ? new Date(task.dueDate).toLocaleDateString()
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="mt-4 flex items-center justify-between">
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
      )}
    </div>
  );
}
