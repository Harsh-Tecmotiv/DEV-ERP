import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { tasksApi } from "@/lib/api";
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
import { AlertCircle, ArrowLeft, Ban, CheckCircle2, Clock, Send, Trash2 } from "lucide-react";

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
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Interactive status, blocker, and comment state
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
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
      setActionError(err?.message || "Failed to update task status");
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
                    ? new Date(task.startDate).toLocaleDateString()
                    : "—"}
                </p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wide text-slate-400">
                  Due date
                </p>
                <p className="text-sm text-slate-800">
                  {task.dueDate
                    ? new Date(task.dueDate).toLocaleDateString()
                    : "—"}
                </p>
              </div>
            </div>

            {task.attachments?.length > 0 && (
              <div>
                <p className="text-xs uppercase tracking-wide text-slate-400">
                  Attachments
                </p>
                <ul className="mt-1 space-y-1">
                  {task.attachments.map((attachment: any) => (
                    <li key={attachment.id} className="text-sm">
                      <span className="text-slate-700">
                        {attachment.fileName}
                      </span>{" "}
                      <span className="text-xs text-slate-400">
                        {attachment.mimeType}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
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
    </div>
  );
}
