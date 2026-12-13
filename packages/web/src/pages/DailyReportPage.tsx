import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  dailyReportsApi,
  DailyReport,
  ProjectItem,
  projectsApi,
  SubtaskItem,
  subtasksApi,
  tasksApi,
} from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toaster";
import {
  Save,
  Send,
  Clock,
  CheckCircle2,
  AlertCircle,
  Link2,
  Plus,
  Trash2,
  Sparkles,
  History,
} from "lucide-react";

interface ReportFormData {
  reportDate: string;
  projectId: string;
  taskId: string;
  subtaskId: string;
  tasksWorkedOn: string;
  completedWork: string;
  workInProgress: string;
  pendingWork: string;
  blockers: string;
  plannedWork: string;
}

interface SupportLink {
  name: string;
  url: string;
}

const pad = (n: number) => String(n).padStart(2, "0");

const toDateInput = (value: string | Date) => {
  const d = new Date(value);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const todayString = () => toDateInput(new Date());

const emptyForm = (date: string): ReportFormData => ({
  reportDate: date,
  projectId: "",
  taskId: "",
  subtaskId: "",
  tasksWorkedOn: "",
  completedWork: "",
  workInProgress: "",
  pendingWork: "",
  blockers: "",
  plannedWork: "",
});

const textFields: { key: keyof ReportFormData; label: string; placeholder: string }[] = [
  { key: "tasksWorkedOn", label: "Tasks Worked On", placeholder: "e.g. Login page, API integration" },
  { key: "completedWork", label: "Completed Work", placeholder: "e.g. Fixed login bug on Safari" },
  { key: "workInProgress", label: "Work in Progress", placeholder: "e.g. OAuth setup" },
  { key: "pendingWork", label: "Pending Work", placeholder: "e.g. Unit tests" },
  { key: "blockers", label: "Blockers or Difficulties", placeholder: "e.g. Waiting on API response from team B" },
  { key: "plannedWork", label: "Planned Work for Next Day", placeholder: "e.g. Deploy to staging" },
];

export default function DailyReportPage() {
  const { user, hasRole } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState<ReportFormData>(() => emptyForm(todayString()));
  const [links, setLinks] = useState<SupportLink[]>([]);
  const [report, setReport] = useState<DailyReport | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fillingTasks, setFillingTasks] = useState(false);
  const [recentReports, setRecentReports] = useState<DailyReport[]>([]);
  const [myProjects, setMyProjects] = useState<ProjectItem[]>([]);
  const [myTasks, setMyTasks] = useState<any[]>([]);
  const [mySubtasks, setMySubtasks] = useState<SubtaskItem[]>([]);

  useEffect(() => {
    if (!user) return;
    Promise.all([
      projectsApi.list({ limit: 50 }).catch(() => ({ projects: [] })),
      tasksApi.list({ limit: 100 }).catch(() => ({ tasks: [] })),
    ]).then(([projRes, taskRes]) => {
      setMyProjects(projRes.projects || []);
      setMyTasks(taskRes.tasks || []);
    });
  }, [user]);

  useEffect(() => {
    if (!form.taskId) {
      setMySubtasks([]);
      return;
    }
    let cancelled = false;
    subtasksApi
      .listByTask(form.taskId)
      .then((res) => {
        if (!cancelled) setMySubtasks(res || []);
      })
      .catch(() => {
        if (!cancelled) setMySubtasks([]);
      });
    return () => {
      cancelled = true;
    };
  }, [form.taskId]);

  const loadRecentReports = useCallback(async () => {
    if (!user || hasRole("ADMIN") || hasRole("SUB_ADMIN")) return;
    try {
      const res = await dailyReportsApi.list({ userId: user.id, limit: 15 });
      setRecentReports(res.reports || []);
    } catch {
      // non-fatal
    }
  }, [user, hasRole]);

  useEffect(() => {
    void loadRecentReports();
  }, [loadRecentReports]);

  const handleAutoFillFromTasks = async () => {
    setFillingTasks(true);
    try {
      const res = await tasksApi.list({ limit: 50 });
      const tasks = res.tasks || [];
      const completed = tasks.filter((t: any) => t.status === "COMPLETED").map((t: any) => `- ${t.taskIdentifier}: ${t.title}`);
      const inProgress = tasks.filter((t: any) => t.status === "IN_PROGRESS").map((t: any) => `- ${t.taskIdentifier}: ${t.title}`);
      const pending = tasks.filter((t: any) => t.status === "TODO").map((t: any) => `- ${t.taskIdentifier}: ${t.title}`);
      const blocked = tasks.filter((t: any) => t.status === "BLOCKED").map((t: any) => `- ${t.taskIdentifier}: ${t.title}`);
      const allWorked = [...inProgress, ...completed].slice(0, 10);

      setForm((prev) => ({
        ...prev,
        tasksWorkedOn: prev.tasksWorkedOn || allWorked.join("\n"),
        completedWork: prev.completedWork || completed.join("\n"),
        workInProgress: prev.workInProgress || inProgress.join("\n"),
        pendingWork: prev.pendingWork || pending.join("\n"),
        blockers: prev.blockers || blocked.join("\n"),
      }));
      toast({
        title: "Tasks imported",
        description: "Populated empty fields from your assigned tasks.",
        type: "success",
      });
    } catch (err: any) {
      toast({
        title: "Could not load tasks",
        description: err?.message || "Failed to fetch your tasks.",
        type: "error",
      });
    } finally {
      setFillingTasks(false);
    }
  };

  const awaitingClarification =
    report?.reviews?.[0]?.action === "CLARIFICATION_REQUESTED";
  const locked =
    !!report &&
    (report.status === "REVIEWED" ||
      (report.status === "SUBMITTED" && !awaitingClarification));

  const loadReport = useCallback(
    async (date: string) => {
      if (!user) return;
      setIsLoading(true);
      try {
        const res = await dailyReportsApi.list({
          userId: user.id,
          reportDate: date,
          limit: 1,
        });
        const found = res.reports[0];
        if (!found) {
          setReport(null);
          setForm(emptyForm(date));
          setLinks([]);
          return;
        }
        const details = await dailyReportsApi.get(found.id);
        setReport(details);
        setForm({
          reportDate: toDateInput(details.reportDate),
          projectId: details.projectId ?? "",
          taskId: details.taskId ?? "",
          subtaskId: details.subtaskId ?? "",
          tasksWorkedOn: details.tasksWorkedOn ?? "",
          completedWork: details.completedWork ?? "",
          workInProgress: details.workInProgress ?? "",
          pendingWork: details.pendingWork ?? "",
          blockers: details.blockers ?? "",
          plannedWork: details.plannedWork ?? "",
        });
        setLinks(
          (details.attachments ?? []).map((a) => ({
            name: a.name ?? a.fileName ?? "",
            url: a.url ?? a.filePath ?? "",
          })),
        );
      } catch (err: any) {
        toast({
          title: "Could not load your report",
          description: err?.message || "Please try again.",
          type: "error",
        });
      } finally {
        setIsLoading(false);
      }
    },
    [user],
  );

  useEffect(() => {
    loadReport(form.reportDate);
  }, [loadReport, form.reportDate]);

  const handleChange = (
    key: keyof ReportFormData,
    value: string,
  ) => setForm((prev) => ({ ...prev, [key]: value }));

  const payload = () => ({
    reportDate: form.reportDate,
    projectId: form.projectId || null,
    taskId: form.taskId || null,
    subtaskId: form.subtaskId || null,
    // Send blanks too: the API treats a blank value as "clear this field".
    tasksWorkedOn: form.tasksWorkedOn,
    completedWork: form.completedWork,
    workInProgress: form.workInProgress,
    pendingWork: form.pendingWork,
    blockers: form.blockers,
    plannedWork: form.plannedWork,
    attachments: links
      .filter((l) => l.url.trim())
      .map((l) => ({ type: "link", name: l.name || l.url, url: l.url })),
  });

  const persist = async (): Promise<DailyReport | null> => {
    try {
      const saved = report
        ? await dailyReportsApi.update(report.id, payload())
        : await dailyReportsApi.create(payload());
      setReport((prev) => ({ ...(prev ?? saved), ...saved }));
      return saved;
    } catch (err: any) {
      toast({
        title: "Save failed",
        description: err?.message || "Could not save your report.",
        type: "error",
      });
      return null;
    }
  };

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    const saved = await persist();
    setIsSaving(false);
    if (saved) {
      toast({
        title: "Draft saved",
        description: "Your report draft has been saved.",
        type: "success",
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const saved = await persist();
      if (!saved) return;
      await dailyReportsApi.submit(saved.id);
      toast({
        title: "Report submitted",
        description: "Your daily report has been submitted for review.",
        type: "success",
      });
      await loadReport(form.reportDate);
      await loadRecentReports();
    } catch (err: any) {
      toast({
        title: "Submission failed",
        description: err?.message || "Could not submit your report.",
        type: "error",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const hasContent = Object.entries(form).some(
    ([key, value]) => key !== "reportDate" && value.trim().length > 0,
  );

  if (hasRole("ADMIN") || hasRole("SUB_ADMIN")) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px]">
        <AlertCircle className="h-10 w-10 text-amber-500 mb-4" />
        <h2 className="text-lg font-medium text-slate-900">
          Managers use the Team Reports page
        </h2>
        <p className="text-sm text-slate-500 text-center max-w-md mt-2">
          Admins and Sub-Admins review employee reports from the Team Reports
          page, not this submission form.
        </p>
        <Button onClick={() => navigate("/daily-reports/manager")} className="mt-4">
          Go to Team Reports
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Daily Work Report</h1>
          <p className="text-slate-500">
            Submit your daily work update for {form.reportDate}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!locked ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={fillingTasks || isLoading}
              onClick={() => void handleAutoFillFromTasks()}
            >
              <Sparkles className="mr-1.5 h-4 w-4 text-primary-600" />
              {fillingTasks ? "Loading tasks…" : "Fill from my tasks"}
            </Button>
          ) : null}
          {report && (
            <Badge
              variant={
                report.status === "SUBMITTED"
                  ? "info"
                  : report.status === "REVIEWED"
                    ? "success"
                    : "warning"
              }
            >
              {report.status === "DRAFT" ? "Draft" : report.status === "SUBMITTED" ? "Submitted" : "Reviewed"}
            </Badge>
          )}
        </div>
      </div>

      {awaitingClarification && (
        <div className="p-4 rounded-lg border border-amber-200 bg-amber-50 flex items-start gap-3">
          <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-semibold text-amber-800">
              Clarification requested
            </h3>
            <p className="text-xs text-amber-700 mt-1">
              {report?.reviews?.[0]?.comment ||
                "Your manager asked for clarification. Update the report and submit it again."}
            </p>
          </div>
        </div>
      )}

      {locked && (
        <div className="p-4 rounded-lg border border-green-200 bg-green-50 flex items-start gap-3">
          <CheckCircle2 className="h-5 w-5 text-green-600 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-semibold text-green-800">
              Already submitted for this date
            </h3>
            <p className="text-xs text-green-700 mt-1">
              {report?.status === "REVIEWED"
                ? `Reviewed${report.reviewComment ? `: ${report.reviewComment}` : "."}`
                : "This report is awaiting review. It cannot be edited."}
            </p>
          </div>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Daily Report</CardTitle>
          <CardDescription>
            Record what you worked on today and your plans for tomorrow.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-700">
                  Report Date
                </label>
                <input
                  type="date"
                  value={form.reportDate}
                  max={todayString()}
                  disabled={isLoading}
                  onChange={(e) => handleChange("reportDate", e.target.value)}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-4 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:bg-slate-100"
                />
              </div>
              {isLoading && (
                <div className="flex items-end text-sm text-slate-400">
                  Loading report&hellip;
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-600">
                  Project (optional)
                </label>
                <select
                  value={form.projectId}
                  disabled={locked}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      projectId: e.target.value,
                      taskId: "",
                      subtaskId: "",
                    }))
                  }
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm disabled:bg-slate-100"
                >
                  <option value="">None selected</option>
                  {myProjects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.projectIdentifier} · {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-600">
                  Task (optional)
                </label>
                <select
                  value={form.taskId}
                  disabled={locked}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      taskId: e.target.value,
                      subtaskId: "",
                    }))
                  }
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm disabled:bg-slate-100"
                >
                  <option value="">None selected</option>
                  {myTasks
                    .filter((t) => !form.projectId || t.projectId === form.projectId)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.taskIdentifier} · {t.title}
                      </option>
                    ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-600">
                  Subtask (optional)
                </label>
                <select
                  value={form.subtaskId}
                  disabled={locked || !form.taskId}
                  onChange={(e) => handleChange("subtaskId", e.target.value)}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm disabled:bg-slate-100"
                >
                  <option value="">None selected</option>
                  {mySubtasks.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.subtaskIdentifier} · {s.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-4">
              {textFields.map((field) => (
                <div className="space-y-2" key={field.key}>
                  <label className="text-sm font-medium text-slate-700">
                    {field.label}
                  </label>
                  <textarea
                    value={form[field.key]}
                    disabled={locked}
                    onChange={(e) => handleChange(field.key, e.target.value)}
                    rows={3}
                    placeholder={field.placeholder}
                    className="flex h-24 w-full rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:bg-slate-100"
                  />
                </div>
              ))}

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-medium text-slate-700">
                    Supporting Links
                  </label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={locked}
                    onClick={() => setLinks((prev) => [...prev, { name: "", url: "" }])}
                  >
                    <Plus className="h-4 w-4" /> Add link
                  </Button>
                </div>
                {links.length === 0 && (
                  <p className="text-xs text-slate-400">
                    Optional links to PRs, documents, or designs.
                  </p>
                )}
                {links.map((link, index) => (
                  <div key={index} className="flex flex-col md:flex-row gap-2">
                    <div className="relative flex-1">
                      <Link2 className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                      <input
                        value={link.name}
                        disabled={locked}
                        placeholder="Label"
                        onChange={(e) =>
                          setLinks((prev) =>
                            prev.map((l, i) =>
                              i === index ? { ...l, name: e.target.value } : l,
                            ),
                          )
                        }
                        className="flex h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:bg-slate-100"
                      />
                    </div>
                    <input
                      value={link.url}
                      disabled={locked}
                      placeholder="https://..."
                      onChange={(e) =>
                        setLinks((prev) =>
                          prev.map((l, i) =>
                            i === index ? { ...l, url: e.target.value } : l,
                          ),
                        )
                      }
                      className="flex h-10 flex-[2] rounded-lg border border-slate-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:bg-slate-100"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={locked}
                      onClick={() =>
                        setLinks((prev) => prev.filter((_, i) => i !== index))
                      }
                    >
                      <Trash2 className="h-4 w-4 text-red-500" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 pt-4">
              <Button
                type="button"
                onClick={handleSaveDraft}
                disabled={isSaving || isSubmitting || locked || !hasContent}
                variant="outline"
              >
                <Save className="h-4 w-4" /> {isSaving ? "Saving..." : "Save Draft"}
              </Button>
              <Button
                type="submit"
                disabled={isSubmitting || isSaving || locked || !hasContent}
              >
                {isSubmitting ? (
                  <>
                    <Clock className="h-4 w-4 animate-spin" /> Submitting...
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" /> Submit Report
                  </>
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <History className="h-4 w-4 text-primary-600" />
            My Recent Reports
          </CardTitle>
          <CardDescription>
            Tap any date to view or continue editing a draft.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {recentReports.length === 0 ? (
            <p className="text-sm text-slate-400">No past reports yet.</p>
          ) : (
            <div className="space-y-2">
              {recentReports.map((item) => {
                const dateKey = toDateInput(item.reportDate);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({ ...prev, reportDate: dateKey }))
                    }
                    className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                      form.reportDate === dateKey
                        ? "border-primary-300 bg-primary-50/50"
                        : "border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900">{dateKey}</p>
                      <p className="truncate text-xs text-slate-500">
                        {item.completedWork || item.tasksWorkedOn || item.workInProgress || "Draft report"}
                      </p>
                    </div>
                    <Badge
                      variant={
                        item.status === "REVIEWED"
                          ? "success"
                          : item.status === "SUBMITTED"
                            ? "info"
                            : "warning"
                      }
                    >
                      {item.status}
                    </Badge>
                  </button>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
