import { useCallback, useEffect, useState } from "react";
import { subtasksApi } from "@/lib/api";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";

export function SubtaskCommentsModal({
  subtask,
  onClose,
}: {
  subtask: { id: string; title: string };
  onClose: () => void;
}) {
  const [comments, setComments] = useState<any[] | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setComments(await subtasksApi.getComments(subtask.id));
    } catch (err: any) {
      setError(err?.message || "Could not load comments");
    }
  }, [subtask.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const post = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await subtasksApi.addComment(subtask.id, text.trim());
      setText("");
      await load();
    } catch (err: any) {
      setError(err?.message || "Could not post the comment");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose}>
      <div className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900">{subtask.title}</h2>
        {error ? <p className="text-xs text-red-600">{error}</p> : null}
        {comments?.length === 0 ? <p className="text-sm text-slate-400">No comments yet</p> : null}
        <ul className="space-y-2">
          {comments?.map((c) => (
            <li key={c.id} className="rounded-lg border border-slate-100 p-3">
              <p className="text-xs text-slate-500">
                {c.author?.email} · {new Date(c.createdAt).toLocaleString()}
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{c.content}</p>
            </li>
          ))}
        </ul>
        <form onSubmit={post} className="flex flex-col gap-2 sm:flex-row">
          <input
            value={text}
            maxLength={2000}
            onChange={(e) => setText(e.target.value)}
            placeholder="Write an update…"
            className="h-10 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm"
          />
          <Button type="submit" disabled={busy || !text.trim()}>
            Comment
          </Button>
        </form>
        <div className="flex justify-end">
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  );
}
