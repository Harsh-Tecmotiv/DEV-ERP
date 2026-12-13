import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Calendar,
  FolderKanban,
  Plus,
  Search,
  Users,
  X,
} from "lucide-react";
import { Role } from "@erp/shared";
import { useAuth } from "@/contexts/AuthContext";
import { ProjectItem, projectsApi, usersApi } from "@/lib/api";

const STATUS_BADGE: Record<string, string> = {
  PLANNING: "bg-slate-100 text-slate-700",
  ACTIVE: "bg-blue-50 text-blue-700",
  ON_HOLD: "bg-amber-50 text-amber-700",
  COMPLETED: "bg-emerald-50 text-emerald-700",
  ARCHIVED: "bg-zinc-100 text-zinc-500",
};

const PRIORITY_BADGE: Record<string, string> = {
  LOW: "bg-slate-100 text-slate-600",
  MEDIUM: "bg-sky-50 text-sky-700",
  HIGH: "bg-orange-50 text-orange-700",
  CRITICAL: "bg-red-50 text-red-700",
};

export default function ProjectsPage() {
  const { user } = useAuth();
  const canManage = user?.role === Role.ADMIN || user?.role === Role.SUB_ADMIN;

  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("");

  const [modalOpen, setModalOpen] = useState(false);
  const [teamUsers, setTeamUsers] = useState<Array<{ id: string; email: string; role: string }>>([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState("ACTIVE");
  const [priority, setPriority] = useState("MEDIUM");
  const [startDate, setStartDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);

  const loadProjects = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await projectsApi.list({
        status: statusFilter || undefined,
        search: search.trim() || undefined,
        limit: 50,
      });
      setProjects(res.projects);
    } catch (err: any) {
      setError(err?.message || "Failed to load projects");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    if (!canManage || !modalOpen) return;
    usersApi
      .list({ limit: 100, isActive: true })
      .then((res) => setTeamUsers(res.users))
      .catch(() => setTeamUsers([]));
  }, [canManage, modalOpen]);

  const toggleMember = (id: string) => {
    setSelectedMembers((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError("Project name is required");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await projectsApi.create({
        name: name.trim(),
        description: description.trim() || undefined,
        status,
        priority,
        startDate: startDate ? new Date(`${startDate}T00:00:00`).toISOString() : null,
        dueDate: dueDate ? new Date(`${dueDate}T00:00:00`).toISOString() : null,
        memberIds: selectedMembers,
      });
      setModalOpen(false);
      setName("");
      setDescription("");
      setStartDate("");
      setDueDate("");
      setSelectedMembers([]);
      await loadProjects();
    } catch (err: any) {
      setFormError(err?.message || "Failed to create project");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-xl font-bold text-ink sm:text-2xl">
            Projects
          </h1>
          <p className="text-xs text-ink-500 sm:text-sm">
            Organize tasks, subtasks, and team progress by project.
          </p>
        </div>
        {canManage ? (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-primary-700"
          >
            <Plus className="h-4 w-4" />
            New Project
          </button>
        ) : null}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects..."
            className="w-full rounded-xl border border-line bg-white py-2.5 pl-9 pr-3 text-sm focus:border-primary-500 focus:outline-none"
          />
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {[
            { value: "", label: "All Active" },
            { value: "PLANNING", label: "Planning" },
            { value: "ACTIVE", label: "Active" },
            { value: "ON_HOLD", label: "On Hold" },
            { value: "COMPLETED", label: "Completed" },
            { value: "ARCHIVED", label: "Archived" },
          ].map((opt) => (
            <button
              key={opt.label}
              type="button"
              onClick={() => setStatusFilter(opt.value)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                statusFilter === opt.value
                  ? "bg-ink text-white"
                  : "border border-line bg-white text-ink-600 hover:bg-slate-50"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-44 animate-pulse rounded-2xl bg-white p-4" />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      ) : projects.length === 0 ? (
        <div className="rounded-2xl border border-line bg-white p-8 text-center">
          <FolderKanban className="mx-auto mb-2 h-8 w-8 text-ink-300" />
          <p className="text-sm font-medium text-ink">No projects found</p>
          <p className="mt-1 text-xs text-ink-400">
            {canManage
              ? "Create your first project to organize tasks and subtasks."
              : "Projects you are assigned to will appear here."}
          </p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((project) => {
            const progress = project.stats?.progress ?? 0;
            const activeTasks = project.stats?.activeTasks ?? 0;
            const totalTasks = project.stats?.totalTasks ?? 0;

            return (
              <Link
                key={project.id}
                to={`/projects/${project.id}`}
                className="group flex flex-col justify-between rounded-2xl border border-line bg-white p-4 shadow-xs transition hover:border-primary-300 hover:shadow-md"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-medium text-ink-400">
                      {project.projectIdentifier}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          PRIORITY_BADGE[project.priority] || PRIORITY_BADGE.MEDIUM
                        }`}
                      >
                        {project.priority}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          STATUS_BADGE[project.status] || STATUS_BADGE.ACTIVE
                        }`}
                      >
                        {project.status.replace("_", " ")}
                      </span>
                    </div>
                  </div>

                  <h2 className="mt-2 line-clamp-1 text-base font-semibold text-ink group-hover:text-primary-600">
                    {project.name}
                  </h2>
                  {project.description ? (
                    <p className="mt-1 line-clamp-2 text-xs text-ink-500">
                      {project.description}
                    </p>
                  ) : null}
                </div>

                <div className="mt-4 space-y-2.5">
                  <div>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <span className="text-ink-500">
                        Progress ({project.stats?.completedTasks ?? 0}/{totalTasks} tasks)
                      </span>
                      <span className="font-semibold text-ink">{progress}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-primary-600 transition-all"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-line pt-2.5 text-[11px] text-ink-500">
                    <span className="inline-flex items-center gap-1 truncate">
                      <Users className="h-3.5 w-3.5 shrink-0" />
                      {project.owner?.email?.split("@")[0] ?? "Owner"} ·{" "}
                      {activeTasks} active
                    </span>
                    {project.dueDate ? (
                      <span className="inline-flex shrink-0 items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" />
                        {new Date(project.dueDate).toLocaleDateString()}
                      </span>
                    ) : null}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {modalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleCreate}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-ink">Create Project</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-ink-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {formError ? (
              <div className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">
                {formError}
              </div>
            ) : null}

            <div className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-600">
                  Project Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Mobile ERP Rollout"
                  className="w-full rounded-xl border border-line px-3 py-2 text-sm focus:border-primary-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-ink-600">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Goals, deliverables, scope..."
                  className="w-full rounded-xl border border-line px-3 py-2 text-sm focus:border-primary-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-600">
                    Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    className="w-full rounded-xl border border-line bg-white px-3 py-2 text-sm"
                  >
                    <option value="PLANNING">Planning</option>
                    <option value="ACTIVE">Active</option>
                    <option value="ON_HOLD">On Hold</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-600">
                    Priority
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value)}
                    className="w-full rounded-xl border border-line bg-white px-3 py-2 text-sm"
                  >
                    <option value="LOW">Low</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HIGH">High</option>
                    <option value="CRITICAL">Critical</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-600">
                    Start Date
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-xl border border-line px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-600">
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

              <div>
                <label className="mb-1 block text-xs font-medium text-ink-600">
                  Team Members ({selectedMembers.length} selected)
                </label>
                <div className="max-h-36 space-y-1 overflow-y-auto rounded-xl border border-line p-2">
                  {teamUsers.map((u) => (
                    <label
                      key={u.id}
                      className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        checked={selectedMembers.includes(u.id)}
                        onChange={() => toggleMember(u.id)}
                        className="rounded border-line"
                      />
                      <span className="truncate font-medium text-ink">{u.email}</span>
                      <span className="ml-auto text-[10px] text-ink-400">{u.role}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl border border-line px-4 py-2.5 text-sm font-medium text-ink-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50"
              >
                {saving ? "Creating..." : "Create Project"}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
