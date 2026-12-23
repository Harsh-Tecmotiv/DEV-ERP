// @erp/shared — roles, permissions, and validation schemas shared by API and Web

import { z } from "zod";

/* ------------------------------------------------------------------ */
/* Roles                                                              */
/* ------------------------------------------------------------------ */

export const Role = {
  ADMIN: "ADMIN",
  SUB_ADMIN: "SUB_ADMIN",
  EMPLOYEE: "EMPLOYEE",
} as const;

export type Role = (typeof Role)[keyof typeof Role];

export const TaskStatus = {
  TODO: "TODO",
  IN_PROGRESS: "IN_PROGRESS",
  BLOCKED: "BLOCKED",
  COMPLETED: "COMPLETED",
} as const;

export type TaskStatus = (typeof TaskStatus)[keyof typeof TaskStatus];

export const TaskPriority = {
  LOW: "LOW",
  MEDIUM: "MEDIUM",
  HIGH: "HIGH",
  CRITICAL: "CRITICAL",
} as const;

export type TaskPriority = (typeof TaskPriority)[keyof typeof TaskPriority];

export const EventVisibility = {
  PERSONAL: "PERSONAL",
  TEAM: "TEAM",
  ORGANIZATION: "ORGANIZATION",
} as const;

export type EventVisibility = (typeof EventVisibility)[keyof typeof EventVisibility];

export const EventCategory = {
  MEETING: "MEETING",
  DEADLINE: "DEADLINE",
  WORK: "WORK",
  REMINDER: "REMINDER",
  PERSONAL: "PERSONAL",
  OTHER: "OTHER",
} as const;

export type EventCategory = (typeof EventCategory)[keyof typeof EventCategory];

export const NotificationCategory = {
  TASK: "TASK",
  PROJECT: "PROJECT",
  BLOCKER: "BLOCKER",
  ANNOUNCEMENT: "ANNOUNCEMENT",
  ACCOUNT: "ACCOUNT",
  SYSTEM: "SYSTEM",
} as const;

export type NotificationCategory =
  (typeof NotificationCategory)[keyof typeof NotificationCategory];

export const ProjectStatus = {
  PLANNING: "PLANNING",
  ACTIVE: "ACTIVE",
  ON_HOLD: "ON_HOLD",
  COMPLETED: "COMPLETED",
  ARCHIVED: "ARCHIVED",
} as const;

export type ProjectStatus = (typeof ProjectStatus)[keyof typeof ProjectStatus];

export const DifficultyGrade = {
  A: "A",
  B: "B",
  C: "C",
  D: "D",
  E: "E",
} as const;

export type DifficultyGrade =
  (typeof DifficultyGrade)[keyof typeof DifficultyGrade];

export const WorkloadLevel = {
  NORMAL: "NORMAL",
  HIGH: "HIGH",
  OVERLOADED: "OVERLOADED",
} as const;

export type WorkloadLevel = (typeof WorkloadLevel)[keyof typeof WorkloadLevel];

export const DEFAULT_DIFFICULTY_WEIGHTS: Record<DifficultyGrade, number> = {
  A: 5,
  B: 4,
  C: 3,
  D: 2,
  E: 1,
};

export const DEFAULT_DIFFICULTY_LABELS: Record<DifficultyGrade, string> = {
  A: "Very High",
  B: "High",
  C: "Medium",
  D: "Low",
  E: "Very Low",
};

export const DEFAULT_WORKLOAD_THRESHOLDS = {
  normalMax: 7,
  highMax: 12,
};

export const ALL_ROLES: Role[] = [Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE];

export const ReportExportType = {
  WORK_REPORT: "work-report",
  EMPLOYEES: "employees",
} as const;

export type ReportExportType =
  (typeof ReportExportType)[keyof typeof ReportExportType];

/* ------------------------------------------------------------------ */
/* Permissions                                                        */
/* ------------------------------------------------------------------ */

export const Permission = {
  // Users
  USER_CREATE: "user:create",
  USER_READ: "user:read",
  USER_UPDATE: "user:update",
  USER_DELETE: "user:delete",
  USER_ACTIVATE_DEACTIVATE: "user:activate_deactivate",
  USER_ASSIGN_MANAGER: "user:assign_manager",

  // Tasks
  TASK_CREATE: "task:create",
  TASK_READ: "task:read",
  TASK_UPDATE: "task:update",
  TASK_DELETE: "task:delete",

  // Dashboards / reports
  DASHBOARD_READ: "dashboard:read",
  REPORTS_ALL: "reports:all",
  REPORTS_TEAM: "reports:team",
} as const;

export type Permission = (typeof Permission)[keyof typeof Permission];

// Role → default permissions (backend source of truth)
export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  [Role.ADMIN]: Object.values(Permission),
  [Role.SUB_ADMIN]: [
    Permission.USER_READ,
    Permission.TASK_CREATE,
    Permission.TASK_READ,
    Permission.TASK_UPDATE,
    Permission.DASHBOARD_READ,
    Permission.REPORTS_TEAM,
  ],
  [Role.EMPLOYEE]: [
    Permission.USER_READ, // own profile only
    Permission.TASK_READ, // own tasks only
    Permission.TASK_UPDATE, // own permitted fields only
    Permission.DASHBOARD_READ,
  ],
};

/* ------------------------------------------------------------------ */
/* Zod validation schemas (shared API + frontend contract)           */
/* ------------------------------------------------------------------ */

export const loginSchema = z.object({
  email: z.string().email("Invalid email address"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: z
    .string()
    .min(8, "New password must be at least 8 characters")
    .max(128),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email("Invalid email address"),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(1, "Reset token is required"),
  newPassword: z
    .string()
    .min(8, "New password must be at least 8 characters")
    .max(128),
});

export const inviteUserSchema = z.object({
  email: z.string().email("Invalid email address"),
  role: z.enum([Role.SUB_ADMIN, Role.EMPLOYEE], {
    errorMap: () => ({ message: "Role must be Sub-Admin or Employee" }),
  }),
  department: z.string().optional(),
  reportingManagerId: z.string().uuid("Invalid reporting manager").optional(),
});

export const updateUserSchema = z.object({
  email: z.string().email().optional(),
  role: z.enum([Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE]).optional(),
  isActive: z.boolean().optional(),
  reportingManagerId: z.string().uuid().optional(),
  subAdminId: z.string().uuid().optional().nullable(),
  department: z.string().optional(),
});

export const notificationPreferencesSchema = z.object({
  email: z.boolean().optional(),
  inApp: z.boolean().optional(),
  push: z.boolean().optional(),
});

// Calendar dates (start, due, event day) are plain days, stored as UTC midnight.

export const DEFAULT_TIME_ZONE = "Asia/Kolkata";

/** `YYYY-MM-DD` (anything after the day is ignored) or a Date, as UTC midnight. */
export function toCalendarDate(value?: string | Date | null): Date | null {
  if (!value) return null;
  const key = typeof value === "string" ? value.slice(0, 10) : value.toISOString().slice(0, 10);
  const date = new Date(`${key}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && dateKey(date) === key ? date : null;
}

export function dateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

/** The calendar day it is in `timeZone` at the instant `now`. */
export function todayIn(timeZone: string, now: Date = new Date()): Date {
  // en-CA formats as YYYY-MM-DD
  const key = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return new Date(`${key}T00:00:00Z`);
}

/** The instant at which the calendar day `day` begins in `timeZone`. */
export function zonedDayStart(day: Date, timeZone: string): Date {
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const offset = (instant: number) => {
    const part: Record<string, number> = {};
    for (const { type, value } of format.formatToParts(instant)) part[type] = Number(value);
    const wall = Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second);
    return wall - instant;
  };
  // Second pass settles days on which the offset changes (daylight saving).
  const guess = day.getTime() - offset(day.getTime());
  return new Date(day.getTime() - offset(guess));
}

export const calendarDateSchema = z
  .string()
  .refine((value) => toCalendarDate(value) !== null, "Invalid date");

export const createProjectSchema = z.object({
  name: z.string().min(1, "Project name is required").max(200),
  description: z.string().optional(),
  status: z.enum(["PLANNING", "ACTIVE", "ON_HOLD", "COMPLETED", "ARCHIVED"]).optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
  startDate: calendarDateSchema.optional().nullable(),
  dueDate: calendarDateSchema.optional().nullable(),
  ownerId: z.string().uuid("Invalid project owner").optional(),
  memberIds: z.array(z.string().uuid()).optional(),
});

export const updateProjectSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  description: z.string().optional().nullable(),
  status: z.enum(["PLANNING", "ACTIVE", "ON_HOLD", "COMPLETED", "ARCHIVED"]).optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
  startDate: calendarDateSchema.optional().nullable(),
  dueDate: calendarDateSchema.optional().nullable(),
  ownerId: z.string().uuid("Invalid project owner").optional(),
});

export const createTaskSchema = z.object({
  projectId: z.string().uuid("Project is required").optional(),
  title: z.string().min(1, "Title is required").max(200),
  description: z.string().optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
  difficultyGrade: z.enum(["A", "B", "C", "D", "E"]).optional().nullable(),
  dueDate: calendarDateSchema.optional().nullable(),
  assigneeId: z.string().uuid("Invalid assignee"),
  acknowledgeWorkloadWarning: z.boolean().optional(),
  workloadOverrideReason: z.string().max(500).optional(),
});

export const updateTaskSchema = z.object({
  projectId: z.string().uuid("Invalid project").optional(),
  title: z.string().min(1).max(200).optional(),
  description: z.string().optional(),
  status: z.enum(["TODO", "IN_PROGRESS", "BLOCKED", "COMPLETED"]).optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
  difficultyGrade: z.enum(["A", "B", "C", "D", "E"]).optional().nullable(),
  startDate: calendarDateSchema.optional().nullable(),
  dueDate: calendarDateSchema.optional().nullable(),
  assigneeId: z.string().uuid("Invalid assignee").optional(),
  acknowledgeWorkloadWarning: z.boolean().optional(),
  workloadOverrideReason: z.string().max(500).optional(),
  overrideIncompleteSubtasks: z.boolean().optional(),
  incompleteSubtasksOverrideReason: z.string().max(500).optional(),
});

export const createSubtaskSchema = z.object({
  title: z.string().min(1, "Subtask title is required").max(200),
  description: z.string().optional(),
  status: z.enum(["TODO", "IN_PROGRESS", "BLOCKED", "COMPLETED"]).optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
  difficultyGrade: z.enum(["A", "B", "C", "D", "E"]).optional().nullable(),
  startDate: calendarDateSchema.optional().nullable(),
  dueDate: calendarDateSchema.optional().nullable(),
  assigneeId: z.string().uuid("Invalid assignee"),
  acknowledgeWorkloadWarning: z.boolean().optional(),
  workloadOverrideReason: z.string().max(500).optional(),
});

export const updateSubtaskSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  description: z.string().optional().nullable(),
  status: z.enum(["TODO", "IN_PROGRESS", "BLOCKED", "COMPLETED"]).optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
  difficultyGrade: z.enum(["A", "B", "C", "D", "E"]).optional().nullable(),
  startDate: calendarDateSchema.optional().nullable(),
  dueDate: calendarDateSchema.optional().nullable(),
  assigneeId: z.string().uuid("Invalid assignee").optional(),
  acknowledgeWorkloadWarning: z.boolean().optional(),
  workloadOverrideReason: z.string().max(500).optional(),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type InviteUserInput = z.infer<typeof inviteUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

/* ------------------------------------------------------------------ */
/* API error contract                                                 */
/* ------------------------------------------------------------------ */

export interface ApiError {
  code: string;
  message: string;
  details?: Record<string, string[]>;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: ApiError;
}

/* ------------------------------------------------------------------ */
/* Pagination                                                         */
/* ------------------------------------------------------------------ */

export const paginationSchema = z.object({
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(20),
});

export type PaginationInput = z.infer<typeof paginationSchema>;

/** Files are kept in the database, so the cap stays small. */
export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
