import { CompleteOverrideModal, needsSubtaskOverride } from "@/components/tasks/CompleteOverrideModal";
import { formatDate } from "@/lib/calendar";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ApiError,
  ProjectItem,
  WorkloadAssessmentResponse,
  projectsApi,
  tasksApi,
  usersApi,
  workloadApi,
} from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { WorkloadWarningModal } from "@/components/tasks/WorkloadWarningModal";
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
  Plus,
  Trash2,
} from "lucide-react";

const PAGE_SIZE = 20;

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
  const { user } = useAuth();
  const [tasks, setTasks] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [priority, setPriority] = useState("");
  const [view, setView] = useState<"board" | "table">("board");
  const [override, setOverride] = useState<{ taskId: string; message: string } | null>(null);
  const [movingId, setMovingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create task modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [projectsList, setProjectsList] = useState<ProjectItem[]>([]);
  const [taskProjectId, setTaskProjectId] = useState("");
  const [assignees, setAssignees] = useState<any[]>([]);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDesc, setTaskDesc] = useState("");
  const [taskPriority, setTaskPriority] = useState("MEDIUM");
  const [taskDifficulty, setTaskDifficulty] = useState("C");
  const [taskDueDate, setTaskDueDate] = useState("");
  const [taskAssigneeId, setTaskAssigneeId] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [assessment, setAssessment] = useState<WorkloadAssessmentResponse | null>(null);
  const [warningOpen, setWarningOpen] = useState(false);
  const [pendingTaskPayload, setPendingTaskPayload] = useState<any>(null);

  // Block task modal state
  const [blockingTaskId, setBlockingTaskId] = useState<string | null>(null);
  const [blockReason, setBlockReason] = useState("");
  const [blockedByPerson, setBlockedByPerson] = useState("");
  const [blockDescription, setBlockDescription] = useState("");
  const [blocking, setBlocking] = useState(false);
  const [blockError, setBlockError] = useState<string | null>(null);

  // Delete task modal state (Admin)
  const [deletingTask, setDeletingTask] = useState<{ id: string; title: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const filters = {
        status: status || undefined,
        priority: priority || undefined,
      };
      // The board has no paging, so it needs every task
      const res =
        view === "board"
          ? await tasksApi.listAll(filters)
          : await tasksApi.list({ ...filters, page, limit: PAGE_SIZE });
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

  const isManager = user?.role === "ADMIN" || user?.role === "SUB_ADMIN";

  useEffect(() => {
    if (!isManager || !createOpen || !taskAssigneeId) {
      setAssessment(null);
      return;
    }
    let cancelled = false;
    workloadApi
      .assess({ assigneeId: taskAssigneeId, difficultyGrade: taskDifficulty || undefined })
      .then((res) => {
        if (!cancelled) setAssessment(res);
      })
      .catch(() => {
        if (!cancelled) setAssessment(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isManager, createOpen, taskAssigneeId, taskDifficulty]);

  const openCreateModal = async () => {
    setTaskTitle("");
    setTaskDesc("");
    setTaskPriority("MEDIUM");
    setTaskDifficulty("C");
    setTaskDueDate("");
    setTaskAssigneeId(user?.id ?? "");
    setCreateError(null);
    setAssessment(null);
    setCreateOpen(true);
    try {
      const [usersRes, projRes] = await Promise.all([
        usersApi.listAll({ isActive: true }),
        projectsApi.listAll(),
      ]);
      setAssignees(usersRes.users || []);
      if (!taskAssigneeId && usersRes.users?.length > 0) {
        setTaskAssigneeId(user?.role === "EMPLOYEE" ? user.id : usersRes.users[0].id);
      }
      setProjectsList(projRes.projects || []);
      if (projRes.projects?.length > 0) {
        setTaskProjectId((prev) => prev || projRes.projects[0].id);
      }
    } catch {
      setAssignees(user ? [user] : []);
    }
  };

  const submitCreateTask = async (
    acknowledgeWorkloadWarning = false,
    workloadOverrideReason?: string,
  ) => {
    if (!taskProjectId) {
      setCreateError("Please select a project first (create one in Projects if needed).");
      return;
    }
    const payload = pendingTaskPayload ?? {
      projectId: taskProjectId,
      title: taskTitle.trim(),
      description: taskDesc.trim() || undefined,
      priority: taskPriority,
      ...(isManager ? { difficultyGrade: taskDifficulty } : {}),
      dueDate: taskDueDate || null,
      assigneeId: taskAssigneeId || user?.id || "",
    };

    setCreating(true);
    setCreateError(null);
    try {
      await tasksApi.create({
        ...payload,
        acknowledgeWorkloadWarning,
        workloadOverrideReason,
      });
      setWarningOpen(false);
      setPendingTaskPayload(null);
      setCreateOpen(false);
      await load();
    } catch (err: any) {
      if (err instanceof ApiError && err.code === "WORKLOAD_WARNING") {
        const live = err.payload?.assessment ?? assessment;
        if (live) setAssessment(live);
        setPendingTaskPayload(payload);
        setWarningOpen(true);
      } else {
        setCreateError(err?.message || "Failed to create task");
      }
    } finally {
      setCreating(false);
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isManager && assessment?.warningRequired && !warningOpen) {
      setPendingTaskPayload({
        projectId: taskProjectId,
        title: taskTitle.trim(),
        description: taskDesc.trim() || undefined,
        priority: taskPriority,
        difficultyGrade: taskDifficulty,
        dueDate: taskDueDate || null,
        assigneeId: taskAssigneeId || user?.id || "",
      });
      setWarningOpen(true);
      return;
    }
    await submitCreateTask(false);
  };

  const handleConfirmBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockingTaskId) return;
    setBlocking(true);
    setBlockError(null);
    try {
      await tasksApi.block(blockingTaskId, {
        reason: blockReason.trim(),
        blockedByPerson: blockedByPerson.trim(),
        description: blockDescription.trim() || undefined,
      });
      setBlockingTaskId(null);
      await load();
    } catch (err: any) {
      setBlockError(err?.message || "Failed to block task");
    } finally {
      setBlocking(false);
    }
  };

  const moveTask = async (taskId: string, newStatus: string) => {
    if (newStatus === "BLOCKED") {
      setBlockingTaskId(taskId);
      setBlockReason("");
      setBlockedByPerson("");
      setBlockDescription("");
      setBlockError(null);
      return;
    }

    const currentTask = tasks.find((t) => t.id === taskId);
    setMovingId(taskId);
    setError(null);
    try {
      if (currentTask?.status === "BLOCKED") {
        await tasksApi.resolveBlocker(taskId);
        if (newStatus !== "TODO") {
          await tasksApi.updateStatus(taskId, newStatus);
        }
      } else {
        await tasksApi.updateStatus(taskId, newStatus);
      }
      await load();
    } catch (err: any) {
      if (user?.role !== "EMPLOYEE" && needsSubtaskOverride(err)) {
        setOverride({ taskId, message: err.message });
      } else {
        setError(err?.message || "Could not move the task");
      }
    } finally {
      setMovingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingTask) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await tasksApi.remove(deletingTask.id);
      setDeletingTask(null);
      await load();
    } catch (err: any) {
      setDeleteError(err?.message || "Failed to delete task");
    } finally {
      setDeleting(false);
    }
  };

  const isAdmin = user?.role === "ADMIN";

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
        <div className="flex items-center gap-2">
          <Button onClick={() => void openCreateModal()}>
            <Plus className="mr-1.5 h-4 w-4" /> New task
          </Button>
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
          <div className="grid gap-4 md:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="h-64 animate-pulse rounded-xl border border-slate-100 bg-slate-50"
              />
            ))}
          </div>
        ) : (
          <TaskBoard
            tasks={tasks}
            movingId={movingId}
            onMove={moveTask}
            onDelete={
              isAdmin
                ? (task) => {
                    setDeleteError(null);
                    setDeletingTask({ id: task.id, title: task.title });
                  }
                : undefined
            }
          />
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
                      {isAdmin ? (
                        <th className="px-4 py-3 text-right text-xs font-medium uppercase text-slate-400">
                          Actions
                        </th>
                      ) : null}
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
                            ? formatDate(task.dueDate)
                            : "—"}
                        </td>
                        {isAdmin ? (
                          <td className="px-4 py-3 text-right">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-red-600 hover:bg-red-50"
                              onClick={() => {
                                setDeleteError(null);
                                setDeletingTask({ id: task.id, title: task.title });
                              }}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </td>
                        ) : null}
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

      {/* Create Task Modal */}
      {createOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
          onClick={() => !creating && setCreateOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-semibold text-slate-900">Create Task</h2>
            <form onSubmit={handleCreateTask} className="mt-4 space-y-4">
              {createError ? (
                <div className="rounded-lg bg-red-50 p-3 text-xs text-red-700">
                  {createError}
                </div>
              ) : null}
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Project *
                </label>
                <select
                  required
                  value={taskProjectId}
                  onChange={(e) => setTaskProjectId(e.target.value)}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="">Select project...</option>
                  {projectsList.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.projectIdentifier} · {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Title
                </label>
                <input
                  type="text"
                  required
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="Implement API endpoint"
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Description (optional)
                </label>
                <textarea
                  rows={3}
                  value={taskDesc}
                  onChange={(e) => setTaskDesc(e.target.value)}
                  placeholder="Details and acceptance criteria"
                  className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Priority
                  </label>
                  <select
                    value={taskPriority}
                    onChange={(e) => setTaskPriority(e.target.value)}
                    className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  >
                    <option value="LOW">Low</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HIGH">High</option>
                    <option value="CRITICAL">Critical</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={taskDueDate}
                    onChange={(e) => setTaskDueDate(e.target.value)}
                    className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  />
                </div>
              </div>
              {isManager ? (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Difficulty Grade (Managers Only)
                  </label>
                  <select
                    value={taskDifficulty}
                    onChange={(e) => setTaskDifficulty(e.target.value)}
                    className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  >
                    <option value="A">A — Very High (5 pts)</option>
                    <option value="B">B — High (4 pts)</option>
                    <option value="C">C — Medium (3 pts)</option>
                    <option value="D">D — Low (2 pts)</option>
                    <option value="E">E — Very Low (1 pt)</option>
                  </select>
                </div>
              ) : null}
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Assignee
                </label>
                <select
                  value={taskAssigneeId}
                  onChange={(e) => setTaskAssigneeId(e.target.value)}
                  disabled={user?.role === "EMPLOYEE"}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm disabled:bg-slate-100"
                >
                  {assignees.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.email} ({a.role})
                    </option>
                  ))}
                </select>
              </div>
              {isManager && assessment ? (
                <div
                  className={`rounded-lg border p-2.5 text-xs ${
                    assessment.projectedLevel === "OVERLOADED"
                      ? "border-red-200 bg-red-50 text-red-700"
                      : assessment.projectedLevel === "HIGH"
                        ? "border-amber-200 bg-amber-50 text-amber-700"
                        : "border-emerald-200 bg-emerald-50 text-emerald-700"
                  }`}
                >
                  Workload: <strong>{assessment.totalScore} → {assessment.projectedScore} pts</strong> ({assessment.projectedLevel}) · {assessment.activeTasksCount} tasks, {assessment.activeSubtasksCount} subtasks
                </div>
              ) : null}
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={creating}
                  onClick={() => setCreateOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={creating}>
                  {creating ? "Creating..." : "Create task"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Block Task Modal */}
      {blockingTaskId ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
          onClick={() => !blocking && setBlockingTaskId(null)}
        >
          <div
            className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-semibold text-slate-900">
              Mark Task as Blocked
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Provide the dependency details so your manager is notified.
            </p>
            <form onSubmit={handleConfirmBlock} className="mt-4 space-y-4">
              {blockError ? (
                <div className="rounded-lg bg-red-50 p-3 text-xs text-red-700">
                  {blockError}
                </div>
              ) : null}
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Reason for blocking
                </label>
                <input
                  type="text"
                  required
                  value={blockReason}
                  onChange={(e) => setBlockReason(e.target.value)}
                  placeholder="Waiting for API schema approval"
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Blocked by person / team
                </label>
                <input
                  type="text"
                  required
                  value={blockedByPerson}
                  onChange={(e) => setBlockedByPerson(e.target.value)}
                  placeholder="Backend Team / Jane Doe"
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Additional explanation (optional)
                </label>
                <textarea
                  rows={2}
                  value={blockDescription}
                  onChange={(e) => setBlockDescription(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={blocking}
                  onClick={() => setBlockingTaskId(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={blocking}>
                  {blocking ? "Blocking..." : "Confirm block"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Delete Task Confirmation Modal */}
      {deletingTask ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
          onClick={() => !deleting && setDeletingTask(null)}
        >
          <div
            className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-semibold text-slate-900">Delete Task</h2>
            <p className="mt-1 text-sm text-slate-600">
              Are you sure you want to permanently delete{" "}
              <span className="font-medium text-slate-900">
                {deletingTask.title}
              </span>
              ?
            </p>
            {deleteError ? (
              <div className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-700">
                {deleteError}
              </div>
            ) : null}
            <div className="mt-5 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={deleting}
                onClick={() => setDeletingTask(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
              >
                {deleting ? "Deleting..." : "Delete task"}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
      <CompleteOverrideModal
        message={override?.message ?? null}
        onClose={() => setOverride(null)}
        onConfirm={async (reason) => {
          try {
            await tasksApi.updateStatus(override!.taskId, "COMPLETED", {
              overrideIncompleteSubtasks: true,
              incompleteSubtasksOverrideReason: reason,
            });
            await load();
          } catch (err: any) {
            setError(err?.message || "Could not move the task");
          }
          setOverride(null);
        }}
      />
      <WorkloadWarningModal
        open={warningOpen}
        assessment={assessment}
        submitting={creating}
        onAssignAnyway={(reason) => void submitCreateTask(true, reason)}
        onChooseAnother={() => {
          setWarningOpen(false);
          setPendingTaskPayload(null);
        }}
        onCancel={() => {
          setWarningOpen(false);
          setPendingTaskPayload(null);
          setCreateOpen(false);
        }}
      />
    </div>
  );
}
