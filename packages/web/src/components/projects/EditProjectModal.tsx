import { useState } from "react";
import { projectsApi, ProjectItem } from "@/lib/api";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";

const field =
  "mt-1 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink";

export function EditProjectModal({
  project,
  onClose,
  onSaved,
}: {
  project: ProjectItem;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description ?? "");
  const [priority, setPriority] = useState<string>(project.priority);
  const [startDate, setStartDate] = useState(project.startDate?.slice(0, 10) ?? "");
  const [dueDate, setDueDate] = useState(project.dueDate?.slice(0, 10) ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await projectsApi.update(project.id, {
        name: name.trim(),
        description,
        priority,
        startDate: startDate || null,
        dueDate: dueDate || null,
      });
      await onSaved();
      onClose();
    } catch (err: any) {
      setError(err?.message || "Could not save the project");
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <h2 className="text-lg font-semibold text-ink">Edit project</h2>
        {error ? <p className="rounded-lg bg-danger-soft p-2 text-xs text-danger">{error}</p> : null}
        <label className="block text-xs font-medium text-ink-soft">
          Name
          <input required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} className={field} />
        </label>
        <label className="block text-xs font-medium text-ink-soft">
          Description
          <textarea rows={4} value={description} onChange={(e) => setDescription(e.target.value)} className={field} />
        </label>
        <label className="block text-xs font-medium text-ink-soft">
          Priority
          <select value={priority} onChange={(e) => setPriority(e.target.value)} className={field}>
            <option value="LOW">Low</option>
            <option value="MEDIUM">Medium</option>
            <option value="HIGH">High</option>
            <option value="CRITICAL">Critical</option>
          </select>
        </label>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block text-xs font-medium text-ink-soft">
            Start date
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={field} />
          </label>
          <label className="block text-xs font-medium text-ink-soft">
            Due date
            <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={field} />
          </label>
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving || !name.trim()}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
