import { useState } from "react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { CalendarDays, GripVertical, Loader2, Trash2 } from "lucide-react";

interface BoardTask {
  id: string;
  taskIdentifier?: string;
  title: string;
  status: string;
  priority: string;
  dueDate?: string | null;
  assignee?: { id: string; email: string } | null;
  blockers?: { reason?: string; blockedByPerson?: string }[];
}

interface Column {
  status: string;
  label: string;
  dot: string;
  matches: (taskStatus: string) => boolean;
}

const COLUMNS: Column[] = [
  {
    status: "TODO",
    label: "Pending",
    dot: "bg-slate-400",
    matches: (s) => s === "TODO" || s === "IN_PROGRESS",
  },
  {
    status: "COMPLETED",
    label: "Completed",
    dot: "bg-success",
    matches: (s) => s === "COMPLETED",
  },
  {
    status: "BLOCKED",
    label: "Blocked by Person",
    dot: "bg-warning",
    matches: (s) => s === "BLOCKED",
  },
];

const STATUS_OPTIONS = COLUMNS.map((c) => ({ value: c.status, label: c.label }));

function priorityVariant(priority: string) {
  switch (priority) {
    case "CRITICAL":
      return "destructive" as const;
    case "HIGH":
      return "warning" as const;
    case "LOW":
      return "outline" as const;
    default:
      return "info" as const;
  }
}

interface TaskBoardProps {
  tasks: BoardTask[];
  movingId: string | null;
  onMove: (taskId: string, status: string) => void;
  onDelete?: (task: BoardTask) => void;
}

export function TaskBoard({ tasks, movingId, onMove, onDelete }: TaskBoardProps) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [overColumn, setOverColumn] = useState<string | null>(null);

  const drop = (targetStatus: string) => {
    if (dragId) {
      const task = tasks.find((t) => t.id === dragId);
      const targetColumn = COLUMNS.find((c) => c.status === targetStatus);
      if (task && (!targetColumn?.matches(task.status))) {
        onMove(dragId, targetStatus);
      }
    }
    setDragId(null);
    setOverColumn(null);
  };

  return (
    <div className="grid gap-4 md:grid-cols-3">
      {COLUMNS.map((column) => {
        const columnTasks = tasks.filter((t) => column.matches(t.status));
        const isOver = overColumn === column.status;
        return (
          <section
            key={column.status}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              setOverColumn(column.status);
            }}
            onDragLeave={() => setOverColumn((c) => (c === column.status ? null : c))}
            onDrop={(e) => {
              e.preventDefault();
              drop(column.status);
            }}
            className={`flex min-h-[16rem] flex-col rounded-xl border bg-slate-50/60 transition-colors ${
              isOver
                ? "border-primary-300 bg-primary-50/50 ring-2 ring-primary-200"
                : "border-line"
            }`}
          >
            <header className="flex items-center justify-between border-b border-line px-3 py-2.5">
              <div className="flex items-center gap-2">
                <span className={`h-2 w-2 rounded-full ${column.dot}`} />
                <h3 className="font-display text-sm font-semibold text-ink">
                  {column.label}
                </h3>
              </div>
              <span className="font-mono text-[11px] text-ink-400">
                {columnTasks.length}
              </span>
            </header>

            <div className="flex flex-1 flex-col gap-2 p-2">
              {columnTasks.length === 0 ? (
                <p className="m-auto py-8 text-center text-xs text-ink-300">
                  Drop tasks here
                </p>
              ) : (
                columnTasks.map((task) => (
                  <article
                    key={task.id}
                    draggable={movingId !== task.id}
                    onDragStart={(e) => {
                      setDragId(task.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragEnd={() => {
                      setDragId(null);
                      setOverColumn(null);
                    }}
                    className={`group rounded-lg border border-line bg-white p-3 shadow-panel transition-all hover:border-ink-300 ${
                      dragId === task.id ? "opacity-50" : ""
                    } ${movingId === task.id ? "animate-pulse" : ""}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] text-ink-400">
                        {task.taskIdentifier ?? "TASK"}
                      </span>
                      <div className="flex items-center gap-1">
                        <Badge variant={priorityVariant(task.priority)}>
                          {task.priority}
                        </Badge>
                        {onDelete ? (
                          <button
                            type="button"
                            title="Delete task"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDelete(task);
                            }}
                            className="rounded p-0.5 text-ink-300 opacity-0 transition-opacity hover:bg-red-50 hover:text-red-600 group-hover:opacity-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                        {movingId === task.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-primary-500" />
                        ) : (
                          <GripVertical className="h-3.5 w-3.5 cursor-grab text-ink-300" />
                        )}
                      </div>
                    </div>

                    <Link
                      to={`/tasks/${task.id}`}
                      className="mt-1.5 block text-sm font-medium leading-snug text-ink hover:text-primary-600"
                    >
                      {task.title}
                    </Link>

                    <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-ink-400">
                      <span className="truncate">
                        {task.assignee?.email ?? "Unassigned"}
                      </span>
                      {task.dueDate ? (
                        <span className="flex shrink-0 items-center gap-1">
                          <CalendarDays className="h-3 w-3" />
                          {new Date(task.dueDate).toLocaleDateString(
                            undefined,
                            { month: "short", day: "numeric" },
                          )}
                        </span>
                      ) : null}
                    </div>

                    {task.status === "BLOCKED" && task.blockers?.[0]?.blockedByPerson ? (
                      <p className="mt-1.5 rounded bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-800">
                        Blocked by: {task.blockers[0].blockedByPerson}
                      </p>
                    ) : null}

                    <label className="mt-2 block">
                      <span className="sr-only">Move task</span>
                      <select
                        value={task.status === "IN_PROGRESS" ? "TODO" : task.status}
                        disabled={movingId === task.id}
                        onChange={(e) => onMove(task.id, e.target.value)}
                        className="h-7 w-full rounded-md border border-line bg-white px-1.5 text-[11px] text-ink-500 focus:outline-none focus:ring-2 focus:ring-primary-400"
                      >
                        {STATUS_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </article>
                ))
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
