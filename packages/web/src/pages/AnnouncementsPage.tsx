import { toDateKey } from "@/lib/calendar";
import { useCallback, useEffect, useState } from "react";
import {
  Announcement,
  AnnouncementInput,
  announcementsApi,
} from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Megaphone, Pencil, Plus, Trash2, X } from "lucide-react";

const inputClass =
  "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary-500";

const EMPTY_FORM = {
  title: "",
  description: "",
  audience: "ALL",
  priority: "NORMAL",
  publishAt: "",
  expiresAt: "",
};

function priorityBadge(priority: string) {
  if (priority === "HIGH") return <Badge variant="destructive">High</Badge>;
  if (priority === "LOW") return <Badge variant="outline">Low</Badge>;
  return <Badge variant="info">Normal</Badge>;
}

export default function AnnouncementsPage() {
  const { user } = useAuth();
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const isAdmin = user?.role === "ADMIN";

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await announcementsApi.list();
      setAnnouncements(result.announcements);
      setCanManage(result.canManage);
    } catch (err: any) {
      setError(err?.message || "Failed to load announcements");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM });
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (announcement: Announcement) => {
    setEditingId(announcement.id);
    setForm({
      title: announcement.title,
      description: announcement.description,
      audience: announcement.audience,
      priority: announcement.priority,
      publishAt: toDateKey(new Date(announcement.publishAt)),
      expiresAt: announcement.expiresAt
        ? toDateKey(new Date(announcement.expiresAt))
        : "",
    });
    setFormError(null);
    setFormOpen(true);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    const payload: AnnouncementInput = {
      title: form.title,
      description: form.description,
      priority: form.priority,
      ...(isAdmin && !editingId ? { audience: form.audience } : {}),
      ...(form.publishAt
        ? { publishAt: new Date(`${form.publishAt}T09:00:00`).toISOString() }
        : {}),
      expiresAt: form.expiresAt
        ? new Date(`${form.expiresAt}T23:59:59`).toISOString()
        : null,
    };
    try {
      if (editingId) await announcementsApi.update(editingId, payload);
      else await announcementsApi.create(payload);
      setFormOpen(false);
      await load();
    } catch (err: any) {
      setFormError(err?.message || "Could not save the announcement");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (announcement: Announcement) => {
    if (!window.confirm(`Delete "${announcement.title}"?`)) return;
    try {
      await announcementsApi.remove(announcement.id);
      await load();
    } catch (err: any) {
      setError(err?.message || "Could not delete the announcement");
    }
  };

  const canEdit = (announcement: Announcement) =>
    canManage && (isAdmin || announcement.createdById === user?.id);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Announcements</h1>
          <p className="text-slate-500">
            Organizational news, published with priority and expiry.
          </p>
        </div>
        {canManage ? (
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> New announcement
          </Button>
        ) : null}
      </div>

      {formOpen ? (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">
              {editingId ? "Edit announcement" : "New announcement"}
            </CardTitle>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="text-slate-400 hover:text-slate-600"
            >
              <X className="h-4 w-4" />
            </button>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} className="space-y-3">
              <input
                className={inputClass}
                placeholder="Title"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                required
              />
              <textarea
                className="min-h-24 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                placeholder="Description"
                value={form.description}
                onChange={(e) =>
                  setForm({ ...form, description: e.target.value })
                }
                required
              />
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {isAdmin && !editingId ? (
                  <label className="space-y-1">
                    <span className="text-xs font-medium text-slate-500">
                      Audience
                    </span>
                    <select
                      className={inputClass}
                      value={form.audience}
                      onChange={(e) =>
                        setForm({ ...form, audience: e.target.value })
                      }
                    >
                      <option value="ALL">Everyone</option>
                      <option value="SUB_ADMINS">Sub-Admins</option>
                      <option value="EMPLOYEES">Employees</option>
                    </select>
                  </label>
                ) : null}
                <label className="space-y-1">
                  <span className="text-xs font-medium text-slate-500">
                    Priority
                  </span>
                  <select
                    className={inputClass}
                    value={form.priority}
                    onChange={(e) =>
                      setForm({ ...form, priority: e.target.value })
                    }
                  >
                    <option value="LOW">Low</option>
                    <option value="NORMAL">Normal</option>
                    <option value="HIGH">High</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-slate-500">
                    Publish date
                  </span>
                  <input
                    type="date"
                    className={inputClass}
                    value={form.publishAt}
                    onChange={(e) =>
                      setForm({ ...form, publishAt: e.target.value })
                    }
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-slate-500">
                    Expiry date
                  </span>
                  <input
                    type="date"
                    className={inputClass}
                    value={form.expiresAt}
                    onChange={(e) =>
                      setForm({ ...form, expiresAt: e.target.value })
                    }
                  />
                </label>
              </div>
              {formError ? (
                <p className="text-sm text-red-600">{formError}</p>
              ) : null}
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setFormOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? "Saving…" : editingId ? "Save changes" : "Publish"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-20 animate-pulse rounded-lg border border-slate-100 bg-slate-50"
            />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-lg border border-red-100 bg-red-50/50 py-10 text-center">
          <p className="text-sm text-slate-600">{error}</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => void load()}>
            Retry
          </Button>
        </div>
      ) : announcements.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white py-16 text-center">
          <Megaphone className="mx-auto mb-3 h-10 w-10 text-slate-300" />
          <p className="text-sm text-slate-400">No announcements yet.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {announcements.map((announcement) => (
            <Card key={announcement.id}>
              <CardContent className="space-y-2 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <Megaphone className="h-4 w-4 shrink-0 text-primary-600" />
                    <h3 className="truncate text-base font-semibold text-slate-900">
                      {announcement.title}
                    </h3>
                    {priorityBadge(announcement.priority)}
                    <Badge variant="outline">{announcement.audience}</Badge>
                  </div>
                  {canEdit(announcement) ? (
                    <div className="flex gap-1">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openEdit(announcement)}
                      >
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void remove(announcement)}
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </Button>
                    </div>
                  ) : null}
                </div>
                <p className="whitespace-pre-line text-sm text-slate-600">
                  {announcement.description}
                </p>
                <p className="text-xs text-slate-400">
                  Published {new Date(announcement.publishAt).toLocaleString()}
                  {announcement.expiresAt
                    ? ` · expires ${new Date(announcement.expiresAt).toLocaleDateString()}`
                    : ""}
                  {announcement.createdBy?.email
                    ? ` · by ${announcement.createdBy.email}`
                    : ""}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
