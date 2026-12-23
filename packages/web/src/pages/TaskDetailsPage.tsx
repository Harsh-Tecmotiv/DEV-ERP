import { formatDate } from "@/lib/calendar";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ApiError,
  WorkloadAssessmentResponse,
  subtasksApi,
  tasksApi,
  usersApi,
  workloadApi,
} from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { CompleteOverrideModal, needsSubtaskOverride } from "@/components/tasks/CompleteOverrideModal";
import { TaskAttachments } from "@/components/tasks/TaskAttachments";
import { EditWorkModal } from "@/components/tasks/EditWorkModal";
import { SubtaskCommentsModal } from "@/components/tasks/SubtaskCommentsModal";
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
import { AlertCircle, ArrowLeft, Ban, CheckCircle2, Clock, Plus, Send, Trash2, X } from "lucide-react";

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

export default function TaskDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [task, setTask] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Subtasks & Workload state
  const isManager = user?.role === "ADMIN" || user?.role === "SUB_ADMIN";
  const [subtaskModalOpen, setSubtaskModalOpen] = useState(false);
  const [teamUsers, setTeamUsers] = useState<Array<{ id: string; email: string; role: string }>>([]);
  const [subTitle, setSubTitle] = useState("");
  const [subDesc, setSubDesc] = useState("");
  const [subPriority, setSubPriority] = useState("MEDIUM");
  const [subDifficulty, setSubDifficulty] = useState("");
  const [subAssigneeId, setSubAssigneeId] = useState("");
  const [subDueDate, setSubDueDate] = useState("");
  const [savingSub, setSavingSub] = useState(false);
  const [subError, setSubError] = useState<string | null>(null);
  const [subAssessment, setSubAssessment] = useState<WorkloadAssessmentResponse | null>(null);
  const [subWarningOpen, setSubWarningOpen] = useState(false);
  const [pendingSubPayload, setPendingSubPayload] = useState<any>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Interactive status, blocker, and comment state
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [overrideMessage, setOverrideMessage] = useState<string | null>(null);
  const [editingTask, setEditingTask] = useState(false);
  const [editingSub, setEditingSub] = useState<any>(null);
  const [commentingSub, setCommentingSub] = useState<any>(null);
  const [blockOpen, setBlockOpen] = useState(false);
  const [blockReason, setBlockReason] = useState("");
  const [blockedByPerson, setBlockedByPerson] = useState("");
  const [blockDescription, setBlockDescription] = useState("");
  const [commentText, setCommentText] = useState("");
  const [postingComment, setPostingComment] = useState(false);

  const reload = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await tasksApi.get(id);
      setTask(res);
    } catch (err: any) {
      setError(err?.message || "Failed to load task");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // Re-reads the task without the full-page spinner
  const refresh = useCallback(async () => {
    if (id) setTask(await tasksApi.get(id));
  }, [id]);

  useEffect(() => {
    if (!isManager || !subtaskModalOpen) return;
    usersApi.listAll({ isActive: true })
      .then((res) => setTeamUsers(res.users || []))
      .catch(() => setTeamUsers([]));
  }, [isManager, subtaskModalOpen]);

  useEffect(() => {
    if (!isManager || !subtaskModalOpen || !subAssigneeId) {
      setSubAssessment(null);
      return;
    }
    let cancelled = false;
    workloadApi
      .assess({
        assigneeId: subAssigneeId,
        difficultyGrade: subDifficulty || undefined,
      })
      .then((res) => {
        if (!cancelled) setSubAssessment(res);
      })
      .catch(() => {
        if (!cancelled) setSubAssessment(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isManager, subtaskModalOpen, subAssigneeId, subDifficulty]);

  const submitSubtask = async (
    acknowledgeWorkloadWarning = false,
    workloadOverrideReason?: string,
  ) => {
    if (!task) return;
    const payload = pendingSubPayload ?? {
      title: subTitle.trim(),
      description: subDesc.trim() || undefined,
      priority: subPriority,
      ...(subDifficulty ? { difficultyGrade: subDifficulty } : {}),
      assigneeId: subAssigneeId,
      dueDate: subDueDate || null,
    };

    setSavingSub(true);
    setSubError(null);
    try {
      await subtasksApi.create(task.id, {
        ...payload,
        acknowledgeWorkloadWarning,
        workloadOverrideReason,
      });
      setSubWarningOpen(false);
      setPendingSubPayload(null);
      setSubtaskModalOpen(false);
      setSubTitle("");
      setSubDesc("");
      setSubDifficulty("");
      setSubDueDate("");
      await reload();
    } catch (err: any) {
      if (err instanceof ApiError && err.code === "WORKLOAD_WARNING") {
        const live = err.payload?.assessment ?? subAssessment;
        if (live) setSubAssessment(live);
        setPendingSubPayload(payload);
        setSubWarningOpen(true);
      } else {
        setSubError(err?.message || "Failed to create subtask");
      }
    } finally {
      setSavingSub(false);
    }
  };

  const handleSubtaskSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subTitle.trim() || !subAssigneeId) {
      setSubError("Subtask title and assignee are required");
      return;
    }
    if (isManager && subAssessment?.warningRequired && !subWarningOpen) {
      setPendingSubPayload({
        title: subTitle.trim(),
        description: subDesc.trim() || undefined,
        priority: subPriority,
        ...(subDifficulty ? { difficultyGrade: subDifficulty } : {}),
        assigneeId: subAssigneeId,
        dueDate: subDueDate || null,
      });
      setSubWarningOpen(true);
      return;
    }
    await submitSubtask(false);
  };

  const handleSubtaskStatus = async (subtaskId: string, status: string) => {
    try {
      setActionError(null);
      await subtasksApi.updateStatus(subtaskId, status);
      await reload();
    } catch (err: any) {
      setActionError(err?.message || "Failed to update subtask status");
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-slate-500 py-16 justify-center">
        <Clock className="h-4 w-4 animate-spin" /> Loading task…
      </div>
    );
  }

  if (error || !task) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[300px]">
        <AlertCircle className="h-10 w-10 text-red-500 mb-3" />
        <h2 className="text-lg font-medium text-slate-900">Task unavailable</h2>
        <p className="text-sm text-slate-500">{error || "Task not found"}</p>
        <Link to="/tasks" className="text-sm text-primary-600 mt-4 hover:underline">
          Back to tasks
        </Link>
      </div>
    );
  }

  const handleDelete = async () => {
    if (!task) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await tasksApi.remove(task.id);
      navigate("/tasks");
    } catch (err: any) {
      setDeleteError(err?.message || "Failed to delete task");
      setDeleting(false);
    }
  };

  const handleDeleteSubtask = async (sub: any) => {
    if (!window.confirm(`Delete subtask "${sub.title}"? Its comments go with it.`)) return;
    setActionError(null);
    try {
      await subtasksApi.remove(sub.id);
      await refresh();
    } catch (err: any) {
      setActionError(err?.message || "Failed to delete the subtask");
    }
  };

  const handleStatusChange = async (newStatus: string) => {
    if (!task) return;
    setUpdatingStatus(true);
    setActionError(null);
    try {
      if (task.status === "BLOCKED") {
        await tasksApi.resolveBlocker(task.id);
        if (newStatus !== "TODO") {
          await tasksApi.updateStatus(task.id, newStatus);
        }
      } else {
        await tasksApi.updateStatus(task.id, newStatus);
      }
      await reload();
    } catch (err: any) {
      if (isManager && needsSubtaskOverride(err)) setOverrideMessage(err.message);
      else setActionError(err?.message || "Failed to update task status");
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleConfirmBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!task) return;
    setUpdatingStatus(true);
    setActionError(null);
    try {
      await tasksApi.block(task.id, {
        reason: blockReason.trim(),
        blockedByPerson: blockedByPerson.trim(),
        description: blockDescription.trim() || undefined,
      });
      setBlockOpen(false);
      setBlockReason("");
      setBlockedByPerson("");
      setBlockDescription("");
      await reload();
    } catch (err: any) {
      setActionError(err?.message || "Failed to block task");
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!task || !commentText.trim()) return;
    setPostingComment(true);
    setActionError(null);
    try {
      await tasksApi.addComment(task.id, commentText.trim());
      setCommentText("");
      await reload();
    } catch (err: any) {
      setActionError(err?.message || "Failed to post comment");
    } finally {
      setPostingComment(false);
    }
  };

  const canActOnTask =
    user?.role === "ADMIN" ||
    user?.role === "SUB_ADMIN" ||
    task.assigneeId === user?.id;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link
            to="/tasks"
            className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" /> All tasks
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-900">{task.title}</h1>
            {statusBadge(task.status)}
          </div>
          <p className="text-sm text-slate-500">
            {task.taskIdentifier} · {task.priority} priority
          </p>
        </div>

        <div className="flex flex-wrap items-start justify-end gap-2">
        {isManager ? (
          <Button size="sm" variant="outline" onClick={() => setEditingTask(true)}>
            Edit task
          </Button>
        ) : null}
        {user?.role === "ADMIN" ? (
          confirmDelete ? (
            <div className="flex flex-col items-end gap-2 rounded-lg border border-red-200 bg-red-50 p-3">
              <p className="text-xs font-medium text-red-800">
                Delete this task permanently?
              </p>
              {deleteError ? (
                <p className="text-xs text-red-600">{deleteError}</p>
              ) : null}
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={deleting}
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={deleting}
                  onClick={() => void handleDelete()}
                >
                  {deleting ? "Deleting…" : "Confirm delete"}
                </Button>
              </div>
            </div>
          ) : (
            <Button
              size="sm"
              variant="outline"
              className="text-red-600 hover:bg-red-50"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 className="mr-1.5 h-4 w-4" /> Delete task
            </Button>
          )
        ) : null}
        </div>
      </div>

      {actionError ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {actionError}
        </div>
      ) : null}

      {canActOnTask ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white p-3 shadow-panel">
          <span className="mr-1 text-xs font-medium text-slate-500">Quick actions:</span>
          {task.status === "BLOCKED" ? (
            <Button
              size="sm"
              disabled={updatingStatus}
              onClick={() => void handleStatusChange("TODO")}
            >
              <CheckCircle2 className="mr-1.5 h-4 w-4" /> Resolve Blocker
            </Button>
          ) : (
            <>
              {task.status !== "COMPLETED" ? (
                <Button
                  size="sm"
                  disabled={updatingStatus}
                  onClick={() => void handleStatusChange("COMPLETED")}
                >
                  <CheckCircle2 className="mr-1.5 h-4 w-4" /> Mark Completed
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={updatingStatus}
                  onClick={() => void handleStatusChange("TODO")}
                >
                  Reopen as Pending
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                disabled={updatingStatus}
                className="text-amber-700 hover:bg-amber-50"
                onClick={() => {
                  setActionError(null);
                  setBlockOpen(true);
                }}
              >
                <Ban className="mr-1.5 h-4 w-4" /> Mark Blocked
              </Button>
            </>
          )}
        </div>
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <p className="text-xs uppercase tracking-wide text-slate-400">
                Description
              </p>
              <p className="mt-1 text-sm text-slate-800 whitespace-pre-wrap">
                {task.description?.trim() ? task.description : "No description"}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {task.project ? (
                <div>
                  <p className="text-xs uppercase tracking-wide text-slate-400">
                    Project
                  </p>
                  <Link
                    to={`/projects/${task.project.id}`}
                    className="text-sm font-medium text-primary-600 hover:underline"
                  >
                    {task.project.projectIdentifier} · {task.project.name}
                  </Link>
                </div>
              ) : null}
              {isManager ? (
                <div>
                  <p className="text-xs uppercase tracking-wide text-slate-400">
                    Difficulty Grade (Managers Only)
                  </p>
                  <select
                    value={task.difficultyGrade ?? ""}
                    onChange={async (e) => {
                      const val = e.target.value || null;
                      setActionError(null);
                      try {
                        await tasksApi.update(task.id, { difficultyGrade: val });
                        await reload();
                      } catch (err: any) {
                        setActionError(err?.message || "Failed to change the difficulty");
                      }
                    }}
                    className="mt-0.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-sm text-slate-800"
                  >
                    <option value="">Ungraded</option>
                    <option value="A">A — Very High</option>
                    <option value="B">B — High</option>
                    <option value="C">C — Medium</option>
                    <option value="D">D — Low</option>
                    <option value="E">E — Very Low</option>
                  </select>
                </div>
              ) : null}
              <div>
                <p className="text-xs uppercase tracking-wide text-slate-400">
                  Assignee
                </p>
                <p className="text-sm text-slate-800">{task.assignee?.email}</p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wide text-slate-400">
                  Created by
                </p>
                <p className="text-sm text-slate-800">
                  {task.createdBy?.email}
                </p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wide text-slate-400">
                  Start date
                </p>
                <p className="text-sm text-slate-800">
                  {task.startDate
                    ? formatDate(task.startDate)
                    : "—"}
                </p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wide text-slate-400">
                  Due date
                </p>
                <p className="text-sm text-slate-800">
                  {task.dueDate
                    ? formatDate(task.dueDate)
                    : "—"}
                </p>
              </div>
            </div>

            <TaskAttachments
              taskId={task.id}
              attachments={task.attachments ?? []}
              canUpload={canActOnTask}
              userId={user?.id}
              isAdmin={user?.role === "ADMIN"}
              onChanged={refresh}
            />
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Latest blocker</CardTitle>
            </CardHeader>
            <CardContent>
              {task.blockers?.length > 0 ? (
                <div className="rounded-lg border border-red-100 bg-red-50 p-3">
                  <p className="text-sm font-medium text-red-800">
                    {task.blockers[0].reason}
                  </p>
                  <p className="text-xs text-red-600 mt-1">
                    Blocked by {task.blockers[0].blockedByPerson}
                  </p>
                  <p className="text-[11px] text-red-500 mt-1">
                    {new Date(task.blockers[0].blockedDate).toLocaleString()}
                  </p>
                </div>
              ) : (
                <p className="text-sm text-slate-400">No blockers</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Activity</CardTitle>
            </CardHeader>
            <CardContent>
              {task.activities?.length > 0 ? (
                <ul className="space-y-2 max-h-64 overflow-y-auto">
                  {task.activities.map((activity: any) => (
                    <li key={activity.id} className="text-xs text-slate-600">
                      <span className="font-medium text-slate-800">
                        {activity.action}
                      </span>{" "}
                      by {activity.actor?.email}
                      <div className="text-slate-400">
                        {new Date(activity.createdAt).toLocaleString()}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-400">No activity yet</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle>Subtasks</CardTitle>
            <CardDescription>
              {task.subtaskStats?.total > 0
                ? `${task.subtaskStats.completed} of ${task.subtaskStats.total} completed (${task.subtaskStats.progress}%)`
                : "No subtasks yet"}
            </CardDescription>
          </div>
          {isManager ? (
            <Button
              size="sm"
              onClick={() => {
                setSubAssigneeId(task.assigneeId || "");
                setSubError(null);
                setSubtaskModalOpen(true);
              }}
            >
              <Plus className="mr-1 h-4 w-4" />
              Add Subtask
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-3">
          {task.subtaskStats?.total > 0 ? (
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all"
                style={{ width: `${task.subtaskStats.progress ?? 0}%` }}
              />
            </div>
          ) : null}

          {task.subtasks?.length > 0 ? (
            <div className="space-y-2.5">
              {task.subtasks.map((sub: any) => {
                const canUpdateSub = isManager || sub.assigneeId === user?.id;
                return (
                  <div
                    key={sub.id}
                    className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] text-slate-400">
                          {sub.subtaskIdentifier}
                        </span>
                        {statusBadge(sub.status)}
                        <span className="text-[11px] font-medium text-slate-500">
                          {sub.priority}
                        </span>
                        {isManager && sub.difficultyGrade ? (
                          <span className="rounded-full bg-purple-50 px-2 py-0.5 text-[10px] font-semibold text-purple-700">
                            Grade {sub.difficultyGrade}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1 text-sm font-semibold text-slate-900">
                        {sub.title}
                      </p>
                      <p className="text-xs text-slate-500">
                        {sub.assignee?.email}
                        {sub.dueDate
                          ? ` · Due ${formatDate(sub.dueDate)}`
                          : ""}
                      </p>
                    </div>
                    <div className="flex flex-col gap-1.5 sm:items-end">
                    {canUpdateSub ? (
                      <div className="flex flex-wrap gap-1.5">
                        {["TODO", "IN_PROGRESS", "BLOCKED", "COMPLETED"].map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={sub.status === st}
                            onClick={() => void handleSubtaskStatus(sub.id, st)}
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                              sub.status === st
                                ? "bg-slate-900 text-white"
                                : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                            }`}
                          >
                            {st === "IN_PROGRESS"
                              ? "In Progress"
                              : st === "TODO"
                                ? "To Do"
                                : st === "BLOCKED"
                                  ? "Blocked"
                                  : "Done"}
                          </button>
                        ))}
                      </div>
                    ) : null}
                    <div className="flex flex-wrap gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setCommentingSub(sub)}>
                        Comments
                      </Button>
                      {isManager ? (
                        <Button size="sm" variant="ghost" onClick={() => setEditingSub(sub)}>
                          Edit
                        </Button>
                      ) : null}
                      {user?.role === "ADMIN" || (isManager && sub.createdById === user?.id) ? (
                        <Button size="sm" variant="ghost" onClick={() => void handleDeleteSubtask(sub)}>
                          Delete
                        </Button>
                      ) : null}
                    </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-slate-400">No subtasks added to this task.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Comments</CardTitle>
          <CardDescription>
            {task.comments?.length ?? 0} comment(s)
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {canActOnTask ? (
            <form onSubmit={handleAddComment} className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Write an update or reply…"
                className="flex h-10 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
              <Button
                type="submit"
                size="sm"
                className="h-10"
                disabled={postingComment || !commentText.trim()}
              >
                <Send className="mr-1.5 h-4 w-4" />
                {postingComment ? "Posting…" : "Comment"}
              </Button>
            </form>
          ) : null}

          {task.comments?.length > 0 ? (
            <ul className="space-y-3">
              {task.comments.map((comment: any) => (
                <li key={comment.id} className="rounded-lg border border-slate-100 p-3">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-slate-800">
                      {comment.author?.email}
                    </p>
                    <span className="text-xs text-slate-400">
                      {new Date(comment.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-sm text-slate-600 mt-1 whitespace-pre-wrap">
                    {comment.content}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-400">No comments yet</p>
          )}
        </CardContent>
      </Card>

      {blockOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
          onClick={() => !updatingStatus && setBlockOpen(false)}
        >
          <div
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-lg border border-slate-200 bg-white p-5 shadow-xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-semibold text-slate-900">
              Mark Task as Blocked
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Provide the dependency details so your manager is notified.
            </p>
            <form onSubmit={handleConfirmBlock} className="mt-4 space-y-4">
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
                  disabled={updatingStatus}
                  onClick={() => setBlockOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={updatingStatus}>
                  {updatingStatus ? "Blocking…" : "Confirm block"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
      {subtaskModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => !savingSub && setSubtaskModalOpen(false)}
        >
          <div
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">Add Subtask</h2>
              <button
                type="button"
                onClick={() => setSubtaskModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {subError ? (
              <div className="mt-3 rounded-lg bg-red-50 p-2.5 text-xs text-red-700">
                {subError}
              </div>
            ) : null}
            <form onSubmit={handleSubtaskSubmit} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Subtask Title *
                </label>
                <input
                  type="text"
                  required
                  value={subTitle}
                  onChange={(e) => setSubTitle(e.target.value)}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={subDesc}
                  onChange={(e) => setSubDesc(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Priority
                  </label>
                  <select
                    value={subPriority}
                    onChange={(e) => setSubPriority(e.target.value)}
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
                    Difficulty Grade
                  </label>
                  <select
                    value={subDifficulty}
                    onChange={(e) => setSubDifficulty(e.target.value)}
                    className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  >
                    <option value="">Inherit / None</option>
                    <option value="A">A — Very High</option>
                    <option value="B">B — High</option>
                    <option value="C">C — Medium</option>
                    <option value="D">D — Low</option>
                    <option value="E">E — Very Low</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Assignee *
                  </label>
                  <select
                    required
                    value={subAssigneeId}
                    onChange={(e) => setSubAssigneeId(e.target.value)}
                    className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  >
                    <option value="">Select...</option>
                    {teamUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.email}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={subDueDate}
                    onChange={(e) => setSubDueDate(e.target.value)}
                    className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  />
                </div>
              </div>
              {subAssessment ? (
                <div
                  className={`rounded-lg border p-2.5 text-xs ${
                    subAssessment.projectedLevel === "OVERLOADED"
                      ? "border-red-200 bg-red-50 text-red-700"
                      : subAssessment.projectedLevel === "HIGH"
                        ? "border-amber-200 bg-amber-50 text-amber-700"
                        : "border-emerald-200 bg-emerald-50 text-emerald-700"
                  }`}
                >
                  Workload: <strong>{subAssessment.totalScore} → {subAssessment.projectedScore} pts</strong> ({subAssessment.projectedLevel})
                </div>
              ) : null}
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={savingSub}
                  onClick={() => setSubtaskModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={savingSub}>
                  {savingSub ? "Adding…" : "Add Subtask"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {editingTask ? (
        <EditWorkModal
          heading="Edit task"
          item={task}
          onClose={() => setEditingTask(false)}
          onSave={async (changes) => {
            await tasksApi.update(task.id, changes);
            await refresh();
          }}
        />
      ) : null}
      {editingSub ? (
        <EditWorkModal
          heading="Edit subtask"
          item={editingSub}
          onClose={() => setEditingSub(null)}
          onSave={async (changes) => {
            await subtasksApi.update(editingSub.id, changes);
            await refresh();
          }}
        />
      ) : null}
      {commentingSub ? (
        <SubtaskCommentsModal subtask={commentingSub} onClose={() => setCommentingSub(null)} />
      ) : null}

      <CompleteOverrideModal
        message={overrideMessage}
        onClose={() => setOverrideMessage(null)}
        onConfirm={async (reason) => {
          try {
            await tasksApi.updateStatus(task.id, "COMPLETED", {
              overrideIncompleteSubtasks: true,
              incompleteSubtasksOverrideReason: reason,
            });
            await reload();
          } catch (err: any) {
            setActionError(err?.message || "Failed to update task status");
          }
          setOverrideMessage(null);
        }}
      />

      <WorkloadWarningModal
        open={subWarningOpen}
        assessment={subAssessment}
        submitting={savingSub}
        onAssignAnyway={(reason) => void submitSubtask(true, reason)}
        onChooseAnother={() => {
          setSubWarningOpen(false);
          setPendingSubPayload(null);
        }}
        onCancel={() => {
          setSubWarningOpen(false);
          setPendingSubPayload(null);
          setSubtaskModalOpen(false);
        }}
      />
    </div>
  );
}
