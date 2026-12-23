import { useState } from "react";
import { AlertTriangle, CheckCircle2, UserCheck, X } from "lucide-react";
import { WorkloadAssessmentResponse } from "@/lib/api";

interface WorkloadWarningModalProps {
  open: boolean;
  assessment: WorkloadAssessmentResponse | null;
  submitting?: boolean;
  onAssignAnyway: (reason?: string) => void;
  onChooseAnother: () => void;
  onCancel: () => void;
}

export function WorkloadWarningModal({
  open,
  assessment,
  submitting = false,
  onAssignAnyway,
  onChooseAnother,
  onCancel,
}: WorkloadWarningModalProps) {
  const [reason, setReason] = useState("");

  if (!open || !assessment) return null;

  const isOverloaded = assessment.projectedLevel === "OVERLOADED";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-scrim/50 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="workload-warning-title"
    >
      <div className="w-full max-w-md rounded-t-2xl bg-surface p-5 shadow-2xl sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${
                isOverloaded
                  ? "bg-danger-soft text-danger"
                  : "bg-warning-soft text-warning"
              }`}
            >
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div>
              <h3
                id="workload-warning-title"
                className="text-base font-semibold text-ink"
              >
                {isOverloaded ? "Overload Warning" : "High Workload Notice"}
              </h3>
              <p className="text-xs text-ink-soft">{assessment.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1.5 text-muted hover:bg-subtle hover:text-ink"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-line bg-subtle p-3.5 text-sm">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-surface p-2 shadow-xs">
              <p className="text-[11px] text-muted">Current</p>
              <p className="text-base font-bold text-ink">
                {assessment.totalScore} pts
              </p>
              <p className="text-[10px] font-medium text-ink-soft">
                {assessment.level}
              </p>
            </div>
            <div className="rounded-lg bg-surface p-2 shadow-xs">
              <p className="text-[11px] text-muted">New Work</p>
              <p className="text-base font-bold text-primary">
                +{assessment.newWorkWeight} pts
              </p>
              <p className="text-[10px] text-ink-soft">Weight</p>
            </div>
            <div
              className={`rounded-lg p-2 shadow-xs ${
                isOverloaded ? "bg-danger-soft" : "bg-warning-soft"
              }`}
            >
              <p className="text-[11px] text-ink-soft">Projected</p>
              <p
                className={`text-base font-bold ${
                  isOverloaded ? "text-danger" : "text-warning"
                }`}
              >
                {assessment.projectedScore} pts
              </p>
              <p
                className={`text-[10px] font-semibold ${
                  isOverloaded ? "text-danger" : "text-warning"
                }`}
              >
                {assessment.projectedLevel}
              </p>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-line pt-2.5 text-xs text-ink-soft">
            <div>Active tasks: <span className="font-semibold text-ink">{assessment.activeTasksCount}</span></div>
            <div>Active subtasks: <span className="font-semibold text-ink">{assessment.activeSubtasksCount}</span></div>
            <div>Overdue items: <span className="font-semibold text-danger">{assessment.overdueCount}</span></div>
            <div>Blocked items: <span className="font-semibold text-warning">{assessment.blockedCount}</span></div>
            <div className="col-span-2">
              Upcoming deadlines (7d):{" "}
              <span className="font-semibold text-ink">{assessment.upcomingDeadlinesCount}</span>
            </div>
          </div>
        </div>

        {assessment.warningMessage ? (
          <p className="mt-3 text-xs leading-relaxed text-ink-soft">
            {assessment.warningMessage}
          </p>
        ) : null}

        <div className="mt-3">
          <label className="mb-1 block text-xs font-medium text-ink-soft">
            Override note (optional)
          </label>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g., Urgent release, other tasks paused"
            className="w-full rounded-lg border border-line px-3 py-2 text-sm focus:border-primary focus:outline-none"
          />
        </div>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row-reverse">
          <button
            type="button"
            disabled={submitting}
            onClick={() => onAssignAnyway(reason.trim() || undefined)}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-on-accent hover:bg-primary-hover disabled:opacity-50 sm:w-auto"
          >
            <CheckCircle2 className="h-4 w-4" />
            {submitting ? "Assigning..." : "Assign Anyway"}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={onChooseAnother}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-medium text-ink hover:bg-subtle sm:w-auto"
          >
            <UserCheck className="h-4 w-4" />
            Choose Another
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={onCancel}
            className="inline-flex w-full items-center justify-center rounded-xl px-4 py-2.5 text-sm font-medium text-ink-soft hover:bg-subtle sm:w-auto"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
