import { EditProjectModal } from "@/components/projects/EditProjectModal";
import { formatDate } from "@/lib/calendar";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Plus,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { Role } from "@erp/shared";
import { useAuth } from "@/contexts/AuthContext";
import {
  ApiError,
  ProjectItem,
  WorkloadAssessmentResponse,
  projectsApi,
  tasksApi,
  usersApi,
  workloadApi,
} from "@/lib/api";
import { WorkloadWarningModal } from "@/components/tasks/WorkloadWarningModal";

const GRADE_OPTIONS = [
  { value: "A", label: "A — Very High (5 pts)" },
  { value: "B", label: "B — High (4 pts)" },
  { value: "C", label: "C — Medium (3 pts)" },
  { value: "D", label: "D — Low (2 pts)" },
  { value: "E", label: "E — Very Low (1 pt)" },
];

export default function ProjectDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canManage = user?.role === Role.ADMIN || user?.role === Role.SUB_ADMIN;
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingProject, setDeletingProject] = useState(false);

  const [project, setProject] = useState<ProjectItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [teamUsers, setTeamUsers] = useState<Array<{ id: string; email: string; role: string }>>([]);
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [memberModalOpen, setMemberModalOpen] = useState(false);

  // Create Task state
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDesc, setTaskDesc] = useState("");
  const [taskPriority, setTaskPriority] = useState("MEDIUM");
  const [difficultyGrade, setDifficultyGrade] = useState("C");
  const [assigneeId, setAssigneeId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [savingTask, setSavingTask] = useState(false);
  const [taskFormError, setTaskFormError] = useState<string | null>(null);

  // Workload live preview & warning modal
  const [assessment, setAssessment] = useState<WorkloadAssessmentResponse | null>(null);
  const [warningOpen, setWarningOpen] = useState(false);
  const [pendingPayload, setPendingPayload] = useState<any>(null);

  const [editOpen, setEditOpen] = useState(false);
  const [memberError, setMemberError] = useState<string | null>(null);

  // Add member state
  const [newMemberId, setNewMemberId] = useState("");

  const loadProject = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await projectsApi.get(id);
      setProject(res);
    } catch (err: any) {
      setError(err?.message || "Failed to load project");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadProject();
  }, [loadProject]);

  useEffect(() => {
    if (!canManage) return;
    usersApi.listAll({ isActive: true })
      .then((res) => setTeamUsers(res.users))
      .catch(() => setTeamUsers([]));
  }, [canManage]);

  useEffect(() => {
    if (!canManage || !taskModalOpen || !assigneeId) {
      setAssessment(null);
      return;
    }
    let cancelled = false;
    workloadApi
      .assess({ assigneeId, difficultyGrade: difficultyGrade || undefined })
      .then((res) => {
        if (!cancelled) setAssessment(res);
      })
      .catch(() => {
        if (!cancelled) setAssessment(null);
      });
    return () => {
      cancelled = true;
    };
  }, [canManage, taskModalOpen, assigneeId, difficultyGrade]);

  const submitTask = async (
    acknowledgeWorkloadWarning = false,
    workloadOverrideReason?: string,
  ) => {
    if (!id || !taskTitle.trim() || !assigneeId) {
      setTaskFormError("Title and assignee are required");
      return;
    }
    const payload = pendingPayload ?? {
      projectId: id,
      title: taskTitle.trim(),
      description: taskDesc.trim() || undefined,
      priority: taskPriority,
      difficultyGrade,
      assigneeId,
      dueDate: dueDate || null,
    };

    setSavingTask(true);
    setTaskFormError(null);
    try {
      await tasksApi.create({
        ...payload,
        acknowledgeWorkloadWarning,
        workloadOverrideReason,
      });
      setWarningOpen(false);
      setPendingPayload(null);
      setTaskModalOpen(false);
      setTaskTitle("");
      setTaskDesc("");
      setDueDate("");
      await loadProject();
    } catch (err: any) {
      if (err instanceof ApiError && err.code === "WORKLOAD_WARNING") {
        const liveAssessment = err.payload?.assessment ?? assessment;
        if (liveAssessment) setAssessment(liveAssessment);
        setPendingPayload(payload);
        setWarningOpen(true);
      } else {
        setTaskFormError(err?.message || "Failed to create task");
      }
    } finally {
      setSavingTask(false);
    }
  };

  const handleTaskFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim() || !assigneeId) {
      setTaskFormError("Title and assignee are required");
      return;
    }
    if (assessment?.warningRequired && !warningOpen) {
      setPendingPayload({
        projectId: id,
        title: taskTitle.trim(),
        description: taskDesc.trim() || undefined,
        priority: taskPriority,
        difficultyGrade,
        assigneeId,
        dueDate: dueDate || null,
      });
      setWarningOpen(true);
      return;
    }
    await submitTask(false);
  };

  const handleStatusChange = async (newStatus: string) => {
    if (!id) return;
    try {
      await projectsApi.update(id, { status: newStatus });
      await loadProject();
    } catch (err: any) {
      setError(err?.message || "Failed to update project status");
    }
  };

  const handleRemoveMember = async (userId: string, email: string) => {
    if (!id || !window.confirm(`Remove ${email} from this project?`)) return;
    setMemberError(null);
    try {
      await projectsApi.removeMember(id, userId);
      await loadProject();
    } catch (err: any) {
      setMemberError(err?.message || "Failed to remove the member");
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !newMemberId) return;
    try {
      await projectsApi.addMembers(id, [newMemberId]);
      setNewMemberId("");
      setMemberModalOpen(false);
      await loadProject();
    } catch (err: any) {
      setError(err?.message || "Failed to add member");
    }
  };

  const handleDeleteProject = async () => {
    if (!id) return;
    setDeletingProject(true);
    setError(null);
    try {
      await projectsApi.remove(id);
      navigate("/projects");
    } catch (err: any) {
      setError(err?.message || "Failed to delete project");
      setConfirmDeleteOpen(false);
    } finally {
      setDeletingProject(false);
    }
  };

  if (loading) {
    return <div className="h-48 animate-pulse rounded-2xl bg-surface p-6" />;
  }

  if (error || !project) {
    return (
      <div className="space-y-3">
        <Link to="/projects" className="inline-flex items-center gap-1 text-sm text-primary">
          <ArrowLeft className="h-4 w-4" /> Back to Projects
        </Link>
        <div className="rounded-2xl border border-danger/30 bg-danger-soft p-4 text-sm text-danger">
          {error || "Project not found"}
        </div>
      </div>
    );
  }

  const tasks = project.tasks ?? [];
  const members = project.members ?? [];
  const progress = project.stats?.progress ?? 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link
            to="/projects"
            className="inline-flex items-center gap-1 text-xs font-medium text-ink-soft hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Projects
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs text-muted">
              {project.projectIdentifier}
            </span>
            <h1 className="font-display text-xl font-bold text-ink sm:text-2xl">
              {project.name}
            </h1>
          </div>
          {project.description ? (
            <p className="mt-1 text-sm text-ink-soft">{project.description}</p>
          ) : null}
        </div>

        {canManage ? (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={project.status}
              onChange={(e) => handleStatusChange(e.target.value)}
              className="rounded-xl border border-line bg-surface px-3 py-2 text-xs font-medium text-ink"
              aria-label="Project status"
            >
              <option value="PLANNING">Planning</option>
              <option value="ACTIVE">Active</option>
              <option value="ON_HOLD">On Hold</option>
              <option value="COMPLETED">Completed</option>
              <option value="ARCHIVED">Archived</option>
            </select>
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:bg-subtle"
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => setTaskModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-on-accent hover:bg-primary-hover"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Task
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-danger/30 bg-danger-soft px-3 py-2 text-xs font-semibold text-danger hover:bg-danger-soft"
              title="Delete empty project"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          </div>
        ) : null}
      </div>

      {/* Progress + timeline card */}
      <div className="grid gap-3 rounded-2xl border border-line bg-surface p-4 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-medium text-ink-soft">
              Project Progress ({project.stats?.completedTasks ?? 0}/{project.stats?.totalTasks ?? 0} tasks completed)
            </span>
            <span className="font-bold text-ink">{progress}%</span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-subtle">
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
        <div className="flex flex-col justify-center gap-1 border-t border-line pt-3 text-xs text-ink-soft sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0">
          <span className="inline-flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5" />
            Owner: <strong className="text-ink">{project.owner?.email}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5" />
            Due:{" "}
            <strong className="text-ink">
              {project.dueDate ? formatDate(project.dueDate) : "No due date"}
            </strong>
          </span>
        </div>
      </div>

      {/* Tasks section */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-ink">
            Tasks ({tasks.length})
          </h2>
        </div>

        {tasks.length === 0 ? (
          <div className="rounded-2xl border border-line bg-surface p-6 text-center text-sm text-ink-soft">
            No tasks in this project yet.
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {tasks.map((t: any) => {
              const subCount = t.subtasks?.length ?? 0;
              const subDone =
                t.subtasks?.filter((s: any) => s.status === "COMPLETED").length ?? 0;
              const subPct = subCount > 0 ? Math.round((subDone / subCount) * 100) : null;

              return (
                <Link
                  key={t.id}
                  to={`/tasks/${t.id}`}
                  className="rounded-2xl border border-line bg-surface p-4 shadow-xs transition hover:border-primary/30"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-muted">
                      {t.taskIdentifier}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {canManage && t.difficultyGrade ? (
                        <span className="rounded-full bg-info-soft px-2 py-0.5 text-[10px] font-semibold text-info">
                          Grade {t.difficultyGrade}
                        </span>
                      ) : null}
                      <span className="rounded-full bg-subtle px-2 py-0.5 text-[10px] font-semibold text-ink-soft">
                        {t.status}
                      </span>
                    </div>
                  </div>
                  <p className="mt-1.5 font-semibold text-ink">{t.title}</p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 text-xs text-ink-soft">
                    <span className="min-w-0 truncate">{t.assignee?.email}</span>
                    {t.dueDate ? (
                      <span>Due {formatDate(t.dueDate)}</span>
                    ) : null}
                  </div>
                  {subPct !== null ? (
                    <div className="mt-2.5">
                      <div className="mb-1 flex justify-between text-[11px] text-ink-soft">
                        <span>Subtasks ({subDone}/{subCount})</span>
                        <span>{subPct}%</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-subtle">
                        <div
                          className="h-full rounded-full bg-success"
                          style={{ width: `${subPct}%` }}
                        />
                      </div>
                    </div>
                  ) : null}
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {/* Members section */}
      <div className="rounded-2xl border border-line bg-surface p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-ink">
            Project Members ({members.length})
          </h2>
          {canManage ? (
            <button
              type="button"
              onClick={() => setMemberModalOpen(true)}
              className="inline-flex items-center gap-1 rounded-xl border border-line px-3 py-1.5 text-xs font-medium text-ink hover:bg-subtle"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Add Member
            </button>
          ) : null}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {members.map((m) => (
            <div
              key={m.id}
              className="inline-flex items-center gap-2 rounded-full border border-line bg-subtle px-3 py-1 text-xs"
            >
              <span className="font-medium text-ink">{m.user.email}</span>
              <span className="text-[10px] text-muted">{m.role}</span>
              {canManage && m.userId !== project.ownerId ? (
                <button
                  type="button"
                  onClick={() => void handleRemoveMember(m.userId, m.user.email)}
                  aria-label={`Remove ${m.user.email}`}
                  className="rounded-full px-1 text-muted hover:text-danger"
                >
                  ✕
                </button>
              ) : null}
            </div>
          ))}
        </div>
      </div>

      {memberError ? <p className="text-sm text-danger">{memberError}</p> : null}

      {editOpen ? (
        <EditProjectModal project={project} onClose={() => setEditOpen(false)} onSaved={loadProject} />
      ) : null}

      {/* Add Task Modal */}
      {taskModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-scrim/50 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleTaskFormSubmit}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-surface p-5 shadow-2xl sm:rounded-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-ink">Create Task in {project.name}</h2>
              <button
                type="button"
                onClick={() => setTaskModalOpen(false)}
                className="rounded-lg p-1.5 text-muted hover:bg-subtle"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {taskFormError ? (
              <div className="mt-3 rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger">
                {taskFormError}
              </div>
            ) : null}

            <div className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-soft">
                  Task Title *
                </label>
                <input
                  type="text"
                  required
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  className="w-full rounded-xl border border-line px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-ink-soft">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={taskDesc}
                  onChange={(e) => setTaskDesc(e.target.value)}
                  className="w-full rounded-xl border border-line px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-soft">
                    Priority
                  </label>
                  <select
                    value={taskPriority}
                    onChange={(e) => setTaskPriority(e.target.value)}
                    className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm"
                  >
                    <option value="LOW">Low</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HIGH">High</option>
                    <option value="CRITICAL">Critical</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-soft">
                    Difficulty Grade (Managers Only)
                  </label>
                  <select
                    value={difficultyGrade}
                    onChange={(e) => setDifficultyGrade(e.target.value)}
                    className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm"
                  >
                    {GRADE_OPTIONS.map((g) => (
                      <option key={g.value} value={g.value}>
                        {g.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-soft">
                    Assignee *
                  </label>
                  <select
                    required
                    value={assigneeId}
                    onChange={(e) => setAssigneeId(e.target.value)}
                    className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm"
                  >
                    <option value="">Select employee...</option>
                    {teamUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.email}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-soft">
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full rounded-xl border border-line px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {assessment ? (
                <div
                  className={`rounded-xl border p-3 text-xs ${
                    assessment.projectedLevel === "OVERLOADED"
                      ? "border-danger/30 bg-danger-soft text-danger"
                      : assessment.projectedLevel === "HIGH"
                        ? "border-warning/30 bg-warning-soft text-warning"
                        : "border-success/30 bg-success-soft text-success"
                  }`}
                >
                  <div className="flex items-center justify-between font-semibold">
                    <span>
                      Workload: {assessment.totalScore} → {assessment.projectedScore} pts
                    </span>
                    <span>{assessment.projectedLevel}</span>
                  </div>
                  <p className="mt-1">
                    Active: {assessment.activeTasksCount} tasks, {assessment.activeSubtasksCount} subtasks · Overdue: {assessment.overdueCount}
                  </p>
                </div>
              ) : null}
            </div>

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setTaskModalOpen(false)}
                className="rounded-xl border border-line px-4 py-2.5 text-sm font-medium text-ink-soft"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingTask}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-on-accent hover:bg-primary-hover disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                {savingTask ? "Creating..." : "Create Task"}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Add Member Modal */}
      {memberModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-scrim/50 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleAddMember}
            className="w-full max-w-md rounded-t-2xl bg-surface p-5 shadow-2xl sm:rounded-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-ink">Add Project Member</h2>
              <button
                type="button"
                onClick={() => setMemberModalOpen(false)}
                className="rounded-lg p-1.5 text-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <select
              required
              value={newMemberId}
              onChange={(e) => setNewMemberId(e.target.value)}
              className="mt-4 w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm"
            >
              <option value="">Select user...</option>
              {teamUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.email} ({u.role})
                </option>
              ))}
            </select>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMemberModalOpen(false)}
                className="rounded-xl border border-line px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-accent"
              >
                Add
              </button>
            </div>
          </form>
        </div>
      ) : null}

      <WorkloadWarningModal
        open={warningOpen}
        assessment={assessment}
        submitting={savingTask}
        onAssignAnyway={(reason) => void submitTask(true, reason)}
        onChooseAnother={() => {
          setWarningOpen(false);
          setPendingPayload(null);
        }}
        onCancel={() => {
          setWarningOpen(false);
          setPendingPayload(null);
          setTaskModalOpen(false);
        }}
      />

      {confirmDeleteOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-scrim/50 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-t-2xl bg-surface p-5 shadow-2xl sm:rounded-2xl">
            <h3 className="text-base font-semibold text-ink">Delete Project?</h3>
            <p className="mt-1.5 text-xs text-ink-soft">
              {tasks.length > 0
                ? `This project still has ${tasks.length} task(s). Archive it instead or remove its tasks before deleting.`
                : `This will permanently delete "${project.name}". This cannot be undone.`}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingProject}
                onClick={() => setConfirmDeleteOpen(false)}
                className="rounded-xl border border-line px-3.5 py-2 text-xs font-medium text-ink"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingProject || tasks.length > 0}
                onClick={() => void handleDeleteProject()}
                className="rounded-xl bg-danger px-3.5 py-2 text-xs font-semibold text-on-accent hover:bg-danger/90 disabled:opacity-50"
              >
                {deletingProject ? "Deleting..." : "Delete Project"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
