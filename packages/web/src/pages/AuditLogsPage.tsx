import { useCallback, useEffect, useState } from "react";
import { AuditLogItem, auditApi } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AlertCircle, ChevronLeft, ChevronRight, ScrollText } from "lucide-react";

const PAGE_SIZE = 25;

const inputClass =
  "h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500";

export default function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [entityType, setEntityType] = useState("");
  const [action, setAction] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await auditApi.list({
        entityType: entityType || undefined,
        action: action || undefined,
        // The log shows local times, so the chosen days are local days too
        startDate: startDate ? new Date(`${startDate}T00:00:00`).toISOString() : undefined,
        endDate: endDate ? new Date(`${endDate}T23:59:59.999`).toISOString() : undefined,
        page,
        limit: PAGE_SIZE,
      });
      setLogs(result.auditLogs);
      setTotal(result.total);
    } catch (err: any) {
      setError(err?.message || "Failed to load audit logs");
    } finally {
      setLoading(false);
    }
  }, [entityType, action, startDate, endDate, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Audit Logs</h1>
        <p className="text-slate-500">
          Append-only record of security-relevant and administrative actions.
        </p>
      </div>

      <div className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-1">
          <span className="text-xs font-medium text-slate-500">Entity</span>
          <select
            className={inputClass}
            value={entityType}
            onChange={(e) => {
              setEntityType(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All entities</option>
            {["User", "Task", "Calendar", "Announcement", "SystemSetting", "Auth", "Notification"].map((entity) => (
              <option key={entity} value={entity}>
                {entity}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-xs font-medium text-slate-500">Action contains</span>
          <input
            className={inputClass}
            placeholder="e.g. /tasks/:id"
            value={action}
            onChange={(e) => {
              setAction(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-xs font-medium text-slate-500">From</span>
          <input
            type="date"
            className={inputClass}
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-xs font-medium text-slate-500">To</span>
          <input
            type="date"
            className={inputClass}
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value);
              setPage(1);
            }}
          />
        </label>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{total} record(s)</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={i}
                  className="h-12 animate-pulse rounded border border-slate-100 bg-slate-50"
                />
              ))}
            </div>
          ) : error ? (
            <div className="py-10 text-center">
              <AlertCircle className="mx-auto mb-2 h-8 w-8 text-red-500" />
              <p className="text-sm text-slate-600">{error}</p>
              <Button variant="outline" size="sm" className="mt-3" onClick={() => void load()}>
                Retry
              </Button>
            </div>
          ) : logs.length === 0 ? (
            <div className="py-14 text-center">
              <ScrollText className="mx-auto mb-3 h-10 w-10 text-slate-300" />
              <p className="text-sm text-slate-400">No audit records match.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-400">
                    <th className="px-3 py-2">Time</th>
                    <th className="px-3 py-2">Actor</th>
                    <th className="px-3 py-2">Action</th>
                    <th className="px-3 py-2">Entity</th>
                    <th className="px-3 py-2">IP</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => (
                    <>
                      <tr
                        key={log.id}
                        onClick={() =>
                          setExpanded((current) =>
                            current === log.id ? null : log.id,
                          )
                        }
                        className="cursor-pointer border-b border-slate-100 hover:bg-slate-50"
                      >
                        <td className="whitespace-nowrap px-3 py-2 text-xs text-slate-500">
                          {new Date(log.createdAt).toLocaleString()}
                        </td>
                        <td className="px-3 py-2">
                          {log.actor?.email ?? "system"}
                        </td>
                        <td className="px-3 py-2 font-mono text-xs text-slate-700">
                          {log.action}
                        </td>
                        <td className="px-3 py-2">
                          <Badge variant="outline">{log.entityType}</Badge>
                          {log.entityId ? (
                            <span className="ml-2 text-xs text-slate-400">
                              {log.entityId.slice(0, 8)}…
                            </span>
                          ) : null}
                        </td>
                        <td className="px-3 py-2 text-xs text-slate-500">
                          {log.ipAddress ?? "—"}
                        </td>
                      </tr>
                      {expanded === log.id ? (
                        <tr key={`${log.id}-details`} className="bg-slate-50">
                          <td colSpan={5} className="px-3 py-3">
                            <pre className="max-h-64 overflow-auto rounded bg-slate-900 p-3 text-xs text-slate-100">
{JSON.stringify(
  { before: log.before, after: log.after, userAgent: log.userAgent },
  null,
  2,
)}
                            </pre>
                          </td>
                        </tr>
                      ) : null}
                    </>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="mt-4 flex items-center justify-between">
            <p className="text-xs text-slate-500">
              Page {page} of {totalPages}
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-4 w-4" /> Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages || loading}
                onClick={() => setPage((p) => p + 1)}
              >
                Next <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
