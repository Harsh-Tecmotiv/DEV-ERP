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

export const DailyReportStatus = {
  DRAFT: "DRAFT",
  SUBMITTED: "SUBMITTED",
  REVIEWED: "REVIEWED",
} as const;

export type DailyReportStatus = (typeof DailyReportStatus)[keyof typeof DailyReportStatus];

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
  REPORT: "REPORT",
  BLOCKER: "BLOCKER",
  ANNOUNCEMENT: "ANNOUNCEMENT",
  ACCOUNT: "ACCOUNT",
  SYSTEM: "SYSTEM",
} as const;

export type NotificationCategory =
  (typeof NotificationCategory)[keyof typeof NotificationCategory];

export const ALL_ROLES: Role[] = [Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE];

export const ReportExportType = {
  EMPLOYEES: "employees",
  TASKS: "tasks",
  DAILY_REPORTS: "daily-reports",
  BLOCKED_TASKS: "blocked-tasks",
  TEAM_PROGRESS: "team-progress",
  DATE_SUMMARIES: "date-summaries",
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

  // Daily reports
  REPORT_READ: "report:read",
  REPORT_CREATE: "report:create",
  REVIEW_REPORT: "review:report",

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
    Permission.REPORT_READ,
    Permission.REVIEW_REPORT,
    Permission.DASHBOARD_READ,
    Permission.REPORTS_TEAM,
  ],
  [Role.EMPLOYEE]: [
    Permission.USER_READ, // own profile only
    Permission.TASK_READ, // own tasks only
    Permission.TASK_UPDATE, // own permitted fields only
    Permission.REPORT_CREATE,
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

export const createTaskSchema = z.object({
  title: z.string().min(1, "Title is required").max(200),
  description: z.string().optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
  dueDate: z.string().datetime().optional().nullable(),
  assigneeId: z.string().uuid("Invalid assignee"),
});

export const updateTaskSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  description: z.string().optional(),
  status: z.enum(["TODO", "IN_PROGRESS", "BLOCKED", "COMPLETED"]).optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
  startDate: z.string().datetime().optional().nullable(),
  dueDate: z.string().datetime().optional().nullable(),
  assigneeId: z.string().uuid("Invalid assignee").optional(),
});

export const dailyReportSchema = z.object({
  reportDate: z.string().datetime().optional(),
  content: z.string().min(1, "Report content is required"),
  hoursWorked: z
    .number()
    .min(0, "Hours worked must be positive")
    .max(24, "Hours worked cannot exceed 24"),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type InviteUserInput = z.infer<typeof inviteUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
export type DailyReportInput = z.infer<typeof dailyReportSchema>;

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
