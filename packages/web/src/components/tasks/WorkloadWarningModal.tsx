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
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="workload-warning-title"
    >
      <div className="w-full max-w-md rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${
                isOverloaded
                  ? "bg-red-100 text-red-600"
                  : "bg-amber-100 text-amber-600"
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
              <p className="text-xs text-ink-500">{assessment.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1.5 text-ink-400 hover:bg-slate-100 hover:text-ink"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-line bg-slate-50 p-3.5 text-sm">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-white p-2 shadow-xs">
              <p className="text-[11px] text-ink-400">Current</p>
              <p className="text-base font-bold text-ink">
                {assessment.totalScore} pts
              </p>
              <p className="text-[10px] font-medium text-ink-500">
                {assessment.level}
              </p>
            </div>
            <div className="rounded-lg bg-white p-2 shadow-xs">
              <p className="text-[11px] text-ink-400">New Work</p>
              <p className="text-base font-bold text-primary-600">
                +{assessment.newWorkWeight} pts
              </p>
              <p className="text-[10px] text-ink-500">Weight</p>
            </div>
            <div
              className={`rounded-lg p-2 shadow-xs ${
                isOverloaded ? "bg-red-50" : "bg-amber-50"
              }`}
            >
              <p className="text-[11px] text-ink-500">Projected</p>
              <p
                className={`text-base font-bold ${
                  isOverloaded ? "text-red-700" : "text-amber-700"
                }`}
              >
                {assessment.projectedScore} pts
              </p>
              <p
                className={`text-[10px] font-semibold ${
                  isOverloaded ? "text-red-600" : "text-amber-600"
                }`}
              >
                {assessment.projectedLevel}
              </p>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-line pt-2.5 text-xs text-ink-600">
            <div>Active tasks: <span className="font-semibold text-ink">{assessment.activeTasksCount}</span></div>
            <div>Active subtasks: <span className="font-semibold text-ink">{assessment.activeSubtasksCount}</span></div>
            <div>Overdue items: <span className="font-semibold text-red-600">{assessment.overdueCount}</span></div>
            <div>Blocked items: <span className="font-semibold text-amber-600">{assessment.blockedCount}</span></div>
            <div className="col-span-2">
              Upcoming deadlines (7d):{" "}
              <span className="font-semibold text-ink">{assessment.upcomingDeadlinesCount}</span>
            </div>
          </div>
        </div>

        {assessment.warningMessage ? (
          <p className="mt-3 text-xs leading-relaxed text-ink-600">
            {assessment.warningMessage}
          </p>
        ) : null}

        <div className="mt-3">
          <label className="mb-1 block text-xs font-medium text-ink-600">
            Override note (optional)
          </label>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g., Urgent release, other tasks paused"
            className="w-full rounded-lg border border-line px-3 py-2 text-sm focus:border-primary-500 focus:outline-none"
          />
        </div>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row-reverse">
          <button
            type="button"
            disabled={submitting}
            onClick={() => onAssignAnyway(reason.trim() || undefined)}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50 sm:w-auto"
          >
            <CheckCircle2 className="h-4 w-4" />
            {submitting ? "Assigning..." : "Assign Anyway"}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={onChooseAnother}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-line bg-white px-4 py-2.5 text-sm font-medium text-ink hover:bg-slate-50 sm:w-auto"
          >
            <UserCheck className="h-4 w-4" />
            Choose Another
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={onCancel}
            className="inline-flex w-full items-center justify-center rounded-xl px-4 py-2.5 text-sm font-medium text-ink-500 hover:bg-slate-100 sm:w-auto"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
