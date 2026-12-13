import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { dailyReportsApi, DailyReport } from "@/lib/api";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toaster";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  MessageSquare,
  Send,
} from "lucide-react";

interface ReportDetailsModalProps {
  reportId: string | null;
  open: boolean;
  onClose: () => void;
  onReviewed: () => void;
  canReview?: boolean;
}

function statusBadge(status: string) {
  switch (status) {
    case "SUBMITTED":
      return <Badge variant="info">Submitted</Badge>;
    case "REVIEWED":
      return <Badge variant="success">Reviewed</Badge>;
    case "DRAFT":
      return <Badge variant="warning">Draft</Badge>;
    default:
      return <Badge variant="outline">{status}</Badge>;
  }
}

function actionBadge(action: string) {
  switch (action) {
    case "REVIEWED":
      return <Badge variant="success">Reviewed</Badge>;
    case "CLARIFICATION_REQUESTED":
      return <Badge variant="warning">Clarification requested</Badge>;
    default:
      return <Badge variant="info">Submitted</Badge>;
  }
}

function Detail({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-slate-400">{label}</p>
      <p className="mt-1 text-sm text-slate-800 whitespace-pre-wrap">
        {value?.trim() ? value : "—"}
      </p>
    </div>
  );
}

export function ReportDetailsModal({
  reportId,
  open,
  onClose,
  onReviewed,
  canReview = true,
}: ReportDetailsModalProps) {
  const [report, setReport] = useState<DailyReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState<"REVIEWED" | "CLARIFICATION_REQUESTED" | null>(null);

  useEffect(() => {
    if (!open || !reportId) return;
    let mounted = true;
    setLoading(true);
    setError(null);
    setComment("");
    dailyReportsApi
      .get(reportId)
      .then((res) => {
        if (mounted) setReport(res);
      })
      .catch((err: any) => {
        if (mounted) setError(err?.message || "Failed to load report");
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [open, reportId]);

  const handleReview = async (
    action: "REVIEWED" | "CLARIFICATION_REQUESTED",
  ) => {
    if (!report) return;
    if (action === "CLARIFICATION_REQUESTED" && !comment.trim()) {
      toast({
        title: "Comment required",
        description: "Explain what needs clarification.",
        type: "error",
      });
      return;
    }
    setSubmitting(action);
    try {
      await dailyReportsApi.review(report.id, {
        action,
        comment: comment.trim() || undefined,
      });
      toast({
        title:
          action === "REVIEWED" ? "Report marked as reviewed" : "Clarification requested",
        description: "The employee has been notified.",
        type: "success",
      });
      onReviewed();
      onClose();
    } catch (err: any) {
      toast({
        title: "Review failed",
        description: err?.message || "Could not save the review.",
        type: "error",
      });
    } finally {
      setSubmitting(null);
    }
  };

  const links = report?.attachments ?? [];
  const awaitingClarification =
    report?.reviews?.[0]?.action === "CLARIFICATION_REQUESTED";

  return (
    <Modal open={open} onClose={onClose} className="max-w-3xl max-h-[90vh] overflow-y-auto">
      {loading && (
        <div className="flex items-center gap-2 text-sm text-slate-500 py-10 justify-center">
          <Clock className="h-4 w-4 animate-spin" /> Loading report&hellip;
        </div>
      )}

      {error && !loading && (
        <div className="flex flex-col items-center py-10 text-center">
          <AlertCircle className="h-8 w-8 text-red-500 mb-2" />
          <p className="text-sm text-slate-600">{error}</p>
        </div>
      )}

      {report && !loading && (
        <div className="space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                {report.user?.email ?? "Daily report"}
              </h2>
              <p className="text-sm text-slate-500">
                {new Date(report.reportDate).toLocaleDateString()} ·{" "}
                {report.submittedAt
                  ? `submitted ${new Date(report.submittedAt).toLocaleString()}`
                  : "not submitted"}
              </p>
            </div>
            {statusBadge(report.status)}
          </div>

          {(report.project || report.task || report.subtask) && (
            <div className="flex flex-wrap gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              {report.project ? (
                <Link
                  to={`/projects/${report.project.id}`}
                  onClick={onClose}
                  className="rounded-md bg-white px-2.5 py-1 font-medium text-primary-600 shadow-xs hover:underline"
                >
                  Project: {report.project.projectIdentifier} · {report.project.name}
                </Link>
              ) : null}
              {report.task ? (
                <Link
                  to={`/tasks/${report.task.id}`}
                  onClick={onClose}
                  className="rounded-md bg-white px-2.5 py-1 font-medium text-primary-600 shadow-xs hover:underline"
                >
                  Task: {report.task.taskIdentifier} · {report.task.title}
                </Link>
              ) : null}
              {report.subtask ? (
                <Link
                  to={report.task ? `/tasks/${report.task.id}` : "/tasks"}
                  onClick={onClose}
                  className="rounded-md bg-white px-2.5 py-1 font-medium text-primary-600 shadow-xs hover:underline"
                >
                  Subtask: {report.subtask.subtaskIdentifier} · {report.subtask.title}
                </Link>
              ) : null}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Detail label="Tasks worked on" value={report.tasksWorkedOn} />
            <Detail label="Completed work" value={report.completedWork} />
            <Detail label="Work in progress" value={report.workInProgress} />
            <Detail label="Pending work" value={report.pendingWork} />
            <Detail label="Blockers / difficulties" value={report.blockers} />
            <Detail label="Planned for next day" value={report.plannedWork} />
          </div>

          {links.length > 0 && (
            <div>
              <p className="text-xs uppercase tracking-wide text-slate-400">
                Supporting links
              </p>
              <ul className="mt-1 space-y-1">
                {links.map((link, index) => {
                  const url = link.url ?? link.filePath ?? "";
                  return (
                    <li key={index} className="text-sm">
                      <a
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary-600 hover:underline break-all"
                      >
                        {link.name ?? link.fileName ?? url}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <div>
            <p className="text-xs uppercase tracking-wide text-slate-400 mb-2">
              Review history
            </p>
            {(report.reviews ?? []).length === 0 ? (
              <p className="text-sm text-slate-400">No review actions yet.</p>
            ) : (
              <ul className="space-y-3 border-l border-slate-200 pl-4">
                {report.reviews!.map((review) => (
                  <li key={review.id}>
                    <div className="flex flex-wrap items-center gap-2">
                      {actionBadge(review.action)}
                      <span className="text-xs text-slate-500">
                        {review.reviewer?.email} ·{" "}
                        {new Date(review.createdAt).toLocaleString()}
                      </span>
                    </div>
                    {review.comment && (
                      <p className="mt-1 text-sm text-slate-700">
                        {review.comment}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {awaitingClarification && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
              Awaiting the employee&apos;s clarification response. Review
              actions are disabled until they resubmit.
            </div>
          )}

          {canReview && report.status === "SUBMITTED" && !awaitingClarification && (
            <div className="border-t border-slate-200 pt-4 space-y-3">
              <label className="text-sm font-medium text-slate-700 flex items-center gap-2">
                <MessageSquare className="h-4 w-4" /> Review comment
              </label>
              <textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                rows={3}
                placeholder="Add a comment, or explain what needs clarification..."
                className="flex w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
              <div className="flex flex-col md:flex-row gap-2 md:justify-end">
                <Button
                  type="button"
                  variant="outline"
                  disabled={!!submitting}
                  onClick={() => handleReview("CLARIFICATION_REQUESTED")}
                >
                  <MessageSquare className="h-4 w-4" />
                  {submitting === "CLARIFICATION_REQUESTED"
                    ? "Sending..."
                    : "Request clarification"}
                </Button>
                <Button
                  type="button"
                  disabled={!!submitting}
                  onClick={() => handleReview("REVIEWED")}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {submitting === "REVIEWED" ? "Saving..." : "Mark reviewed"}
                </Button>
              </div>
            </div>
          )}

          {report.status === "REVIEWED" && report.reviewComment && (
            <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">
              <Send className="inline h-4 w-4 mr-1" />
              {report.reviewComment}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
