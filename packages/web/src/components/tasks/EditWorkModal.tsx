import { useEffect, useState } from "react";
import { ApiError, usersApi, WorkloadAssessmentResponse } from "@/lib/api";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { WorkloadWarningModal } from "@/components/tasks/WorkloadWarningModal";

export interface EditableWork {
  title: string;
  description?: string | null;
  priority: string;
  assigneeId: string;
  dueDate?: string | null;
}

const field =
  "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";

/** Edits a task or a subtask. Only the fields that changed are sent. */
export function EditWorkModal({
  heading,
  item,
  onSave,
  onClose,
}: {
  heading: string;
  item: EditableWork;
  onSave: (changes: Record<string, unknown>) => Promise<unknown>;
  onClose: () => void;
}) {
  const due = item.dueDate?.slice(0, 10) ?? "";
  const [title, setTitle] = useState(item.title);
  const [description, setDescription] = useState(item.description ?? "");
  const [priority, setPriority] = useState(item.priority);
  const [assigneeId, setAssigneeId] = useState(item.assigneeId);
  const [dueDate, setDueDate] = useState(due);
  const [users, setUsers] = useState<Array<{ id: string; email: string }>>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<WorkloadAssessmentResponse | null>(null);

  useEffect(() => {
    usersApi
      .listAll({ isActive: true })
      .then((res) => setUsers(res.users))
      .catch((e) => setError(e?.message || "Could not load people"));
  }, []);

  const changes = () => ({
    ...(title.trim() !== item.title ? { title: title.trim() } : {}),
    ...(description !== (item.description ?? "") ? { description } : {}),
    ...(priority !== item.priority ? { priority } : {}),
    ...(assigneeId !== item.assigneeId ? { assigneeId } : {}),
    ...(dueDate !== due ? { dueDate: dueDate || null } : {}),
  });

  const save = async (extra: Record<string, unknown> = {}) => {
    const changed = changes();
    if (Object.keys(changed).length === 0) return onClose();
    setSaving(true);
    setError(null);
    try {
      await onSave({ ...changed, ...extra });
      onClose();
    } catch (err: any) {
      const assessment = err instanceof ApiError ? err.payload?.assessment : undefined;
      if (assessment) setWarning(assessment);
      else setError(err?.message || "Could not save");
      setSaving(false);
    }
  };

  return (
    <>
      <Modal open={!warning} onClose={onClose}>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <h2 className="text-lg font-semibold text-slate-900">{heading}</h2>
          {error ? <p className="rounded-lg bg-red-50 p-2 text-xs text-red-700">{error}</p> : null}
          <label className="block text-xs font-medium text-slate-700">
            Title
            <input required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} className={field} />
          </label>
          <label className="block text-xs font-medium text-slate-700">
            Description
            <textarea rows={4} value={description} onChange={(e) => setDescription(e.target.value)} className={field} />
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-slate-700">
              Priority
              <select value={priority} onChange={(e) => setPriority(e.target.value)} className={field}>
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="CRITICAL">Critical</option>
              </select>
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Due date
              <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={field} />
            </label>
          </div>
          <label className="block text-xs font-medium text-slate-700">
            Assignee
            <select required value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} className={field}>
              {users.some((u) => u.id === assigneeId) ? null : (
                <option value={assigneeId}>Current assignee</option>
              )}
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.email}
                </option>
              ))}
            </select>
          </label>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || !title.trim()}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        </form>
      </Modal>
      <WorkloadWarningModal
        open={!!warning}
        assessment={warning}
        submitting={saving}
        onAssignAnyway={(reason) =>
          void save({ acknowledgeWorkloadWarning: true, workloadOverrideReason: reason })
        }
        onChooseAnother={() => setWarning(null)}
        onCancel={onClose}
      />
    </>
  );
}
