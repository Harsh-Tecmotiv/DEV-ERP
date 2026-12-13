import { Role } from "@erp/shared";

const API_BASE =
  (import.meta as { env?: { VITE_API_URL?: string } }).env?.VITE_API_URL ||
  "/api/v1";

interface ApiErrorResponse {
  error: { code: string; message: string; details?: Record<string, string[]> };
}

export class ApiError extends Error {
  code: string;
  details?: Record<string, string[]>;
  payload?: any;

  constructor(
    message: string,
    code: string,
    details?: Record<string, string[]>,
    payload?: any,
  ) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.details = details;
    this.payload = payload;
  }
}

async function request<T>(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<T> {
  const res = await fetch(input, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    ...init,
  });

  if (!res.ok) {
    let message = `Request failed: ${res.status}`;
    let code = "HTTP_ERROR";
    let details: Record<string, string[]> | undefined;
    let errPayload: any;
    try {
      const body = (await res.json()) as any;
      errPayload = body;
      message = body.error?.message || body.message || message;
      code = body.error?.code || body.code || code;
      details = body.error?.details;
    } catch {
      // ignore parse errors
    }
    throw new ApiError(message, code, details, errPayload);
  }

  if (res.status === 204) return undefined as T;

  // The API wraps every response in { success, data } (and some endpoints
  // nest it again), while callers expect the raw payload.
  let payload: any = await res.json();
  while (
    payload &&
    typeof payload === "object" &&
    payload.success === true &&
    "data" in payload
  ) {
    payload = payload.data;
  }
  return payload as T;
}

export interface CurrentUser {
  id: string;
  email: string;
  role: Role;
  isActive: boolean;
}

export const authApi = {
  login: (email: string, password: string) =>
    request<{ user: CurrentUser }>(`${API_BASE}/auth/login`, {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),

  logout: () =>
    request<{ message: string }>(`${API_BASE}/auth/logout`, {
      method: "POST",
    }),

  me: () => request<{ user: CurrentUser }>(`${API_BASE}/auth/me`),

  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ message: string }>(`${API_BASE}/auth/change-password`, {
      method: "POST",
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  forgotPassword: (email: string) =>
    request<{ message: string }>(`${API_BASE}/auth/forgot-password`, {
      method: "POST",
      body: JSON.stringify({ email }),
    }),

  resetPassword: (token: string, newPassword: string) =>
    request<{ message: string }>(`${API_BASE}/auth/reset-password`, {
      method: "POST",
      body: JSON.stringify({ token, newPassword }),
    }),

  inviteUser: (data: {
    email: string;
    role: "SUB_ADMIN" | "EMPLOYEE";
    department?: string;
    reportingManagerId?: string;
  }) =>
    request<{ id: string; email: string; role: Role; temporaryPassword?: string }>(
      `${API_BASE}/auth/invite`,
      {
        method: "POST",
        body: JSON.stringify(data),
      },
    ),
};

export const usersApi = {
  list: (params?: {
    role?: string;
    isActive?: boolean;
    search?: string;
    page?: number;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.role) qs.set("role", params.role);
    if (params?.isActive !== undefined) qs.set("isActive", String(params.isActive));
    if (params?.search) qs.set("search", params.search);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.limit) qs.set("limit", String(params.limit));
    return request<{ users: CurrentUser[]; total: number; page: number; limit: number }>(
      `${API_BASE}/users?${qs.toString()}`,
    );
  },

  get: (id: string) => request<{ user: CurrentUser }>(`${API_BASE}/users/${id}`),

  update: (id: string, data: any) =>
    request<{ user: CurrentUser }>(`${API_BASE}/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  activate: (id: string) =>
    request<{ user: CurrentUser }>(`${API_BASE}/users/${id}/activate`, {
      method: "PATCH",
    }),

  deactivate: (id: string) =>
    request<{ user: CurrentUser }>(`${API_BASE}/users/${id}/deactivate`, {
      method: "PATCH",
    }),
};

export const tasksApi = {
  list: (params?: {
    status?: string;
    priority?: string;
    assigneeId?: string;
    createdById?: string;
    assigneeIds?: string[];
    page?: number;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.priority) qs.set("priority", params.priority);
    if (params?.assigneeId) qs.set("assigneeId", params.assigneeId);
    if (params?.createdById) qs.set("createdById", params.createdById);
    if (params?.assigneeIds) {
      params.assigneeIds.forEach((id) => qs.append("assigneeIds", id));
    }
    if (params?.page) qs.set("page", String(params.page));
    if (params?.limit) qs.set("limit", String(params.limit));
    return request<{ tasks: any[]; total: number; page: number; limit: number }>(
      `${API_BASE}/tasks?${qs.toString()}`,
    );
  },

  get: (id: string) => request<any>(`${API_BASE}/tasks/${id}`),

  create: (data: {
    projectId: string;
    title: string;
    description?: string;
    status?: string;
    priority?: string;
    difficultyGrade?: string | null;
    startDate?: string | null;
    dueDate?: string | null;
    assigneeId: string;
    acknowledgeWorkloadWarning?: boolean;
    workloadOverrideReason?: string;
  }) =>
    request<{ task: any }>(`${API_BASE}/tasks`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  update: (id: string, data: any) =>
    request<{ task: any }>(`${API_BASE}/tasks/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  updateStatus: (
    id: string,
    status: string,
    extra?: {
      overrideIncompleteSubtasks?: boolean;
      incompleteSubtasksOverrideReason?: string;
    },
  ) =>
    request<any>(`${API_BASE}/tasks/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status, ...(extra ?? {}) }),
    }),

  block: (
    id: string,
    data: { reason: string; blockedByPerson: string; description?: string },
  ) =>
    request<any>(`${API_BASE}/tasks/${id}/block`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  resolveBlocker: (id: string) =>
    request<any>(`${API_BASE}/tasks/${id}/resolve-blocker`, {
      method: "PATCH",
    }),

  addComment: (id: string, content: string) =>
    request<any>(`${API_BASE}/tasks/${id}/comments`, {
      method: "POST",
      body: JSON.stringify({ content }),
    }),

  remove: (id: string) =>
    request<{ task: any }>(`${API_BASE}/tasks/${id}`, {
      method: "DELETE",
    }),
};

export interface DailyReportLink {
  type?: string;
  name?: string;
  fileName?: string;
  url?: string;
  filePath?: string;
}

export interface DailyReportReview {
  id: string;
  action: "SUBMITTED" | "REVIEWED" | "CLARIFICATION_REQUESTED";
  comment?: string | null;
  createdAt: string;
  reviewer?: { id: string; email: string; role?: string };
}

export interface DailyReport {
  id: string;
  reportDate: string;
  status: "DRAFT" | "SUBMITTED" | "REVIEWED";
  submittedAt?: string | null;
  tasksWorkedOn?: string | null;
  completedWork?: string | null;
  workInProgress?: string | null;
  pendingWork?: string | null;
  blockers?: string | null;
  plannedWork?: string | null;
  attachments?: DailyReportLink[] | null;
  reviewComment?: string | null;
  reviewedAt?: string | null;
  reviewedBy?: { id: string; email: string } | null;
  createdAt: string;
  updatedAt: string;
  user?: { id: string; email: string; role?: string };
  projectId?: string | null;
  taskId?: string | null;
  subtaskId?: string | null;
  project?: { id: string; projectIdentifier: string; name: string } | null;
  task?: { id: string; taskIdentifier: string; title: string } | null;
  subtask?: { id: string; subtaskIdentifier: string; title: string } | null;
  reviews?: DailyReportReview[];
}

export interface DailyReportFilters {
  status?: string;
  userId?: string;
  userIds?: string[];
  subAdminId?: string;
  reportDate?: string;
  startDate?: string;
  endDate?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export interface DailyReportDashboard {
  submittedToday: number;
  pendingReports: number;
  totalEmployees: number;
  employeesWithoutReport: number;
  reportsByStatus: Record<string, number>;
  recentSubmissions: {
    id: string;
    employee: string;
    status: string;
    submittedAt: string | null;
  }[];
  employeeStatuses: {
    userId: string;
    email: string;
    status: "DRAFT" | "SUBMITTED" | "REVIEWED" | "MISSING";
    reportId: string | null;
    submittedAt: string | null;
  }[];
  todaySummary: { completed: number; inProgress: number; blockers: number };
  blockedReports: { id: string; employee: string; blockers: string }[];
}

function reportQuery(params?: DailyReportFilters) {
  const qs = new URLSearchParams();
  if (params?.status) qs.set("status", params.status);
  if (params?.userId) qs.set("userId", params.userId);
  if (params?.subAdminId) qs.set("subAdminId", params.subAdminId);
  if (params?.reportDate) qs.set("reportDate", params.reportDate);
  if (params?.startDate) qs.set("startDate", params.startDate);
  if (params?.endDate) qs.set("endDate", params.endDate);
  if (params?.search) qs.set("search", params.search);
  if (params?.userIds) {
    params.userIds.forEach((id) => qs.append("userIds", id));
  }
  if (params?.page) qs.set("page", String(params.page));
  if (params?.limit) qs.set("limit", String(params.limit));
  return qs.toString();
}

export const dailyReportsApi = {
  list: (params?: DailyReportFilters) =>
    request<{ reports: DailyReport[]; total: number; page: number; limit: number }>(
      `${API_BASE}/daily-reports?${reportQuery(params)}`,
    ),

  get: (id: string) => request<DailyReport>(`${API_BASE}/daily-reports/${id}`),

  create: (data: {
    reportDate?: string;
    projectId?: string | null;
    taskId?: string | null;
    subtaskId?: string | null;
    tasksWorkedOn?: string;
    completedWork?: string;
    workInProgress?: string;
    pendingWork?: string;
    blockers?: string;
    plannedWork?: string;
    attachments?: DailyReportLink[];
  }) =>
    request<DailyReport>(`${API_BASE}/daily-reports`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  update: (
    id: string,
    data: {
      reportDate?: string;
      projectId?: string | null;
      taskId?: string | null;
      subtaskId?: string | null;
      tasksWorkedOn?: string;
      completedWork?: string;
      workInProgress?: string;
      pendingWork?: string;
      blockers?: string;
      plannedWork?: string;
      attachments?: DailyReportLink[];
    },
  ) =>
    request<DailyReport>(`${API_BASE}/daily-reports/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  submit: (id: string) =>
    request<DailyReport>(`${API_BASE}/daily-reports/${id}/submit`, {
      method: "POST",
    }),

  review: (
    id: string,
    data: { action: "REVIEWED" | "CLARIFICATION_REQUESTED"; comment?: string },
  ) =>
    request<DailyReport>(`${API_BASE}/daily-reports/${id}/review`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  dashboard: () =>
    request<DailyReportDashboard>(`${API_BASE}/daily-reports/dashboard`),

  export: (params?: DailyReportFilters) =>
    request<{ data: string; filename: string }>(
      `${API_BASE}/daily-reports/export?${reportQuery(params)}`,
    ),
};

export interface NotificationItem {
  id: string;
  userId: string;
  type: string;
  category: string;
  title: string;
  content: string;
  link?: string | null;
  read: boolean;
  createdAt: string;
}

export const notificationsApi = {
  list: (params?: { category?: string; page?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.category) qs.set("category", params.category);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.limit) qs.set("limit", String(params.limit));
    return request<{
      notifications: NotificationItem[];
      total: number;
      page: number;
      limit: number;
    }>(`${API_BASE}/notifications?${qs.toString()}`);
  },

  unreadCount: () =>
    request<{ count: number }>(`${API_BASE}/notifications/unread-count`),

  markRead: (id: string) =>
    request<NotificationItem>(`${API_BASE}/notifications/${id}/read`, {
      method: "PATCH",
    }),

  markAllRead: () =>
    request<{ count: number }>(`${API_BASE}/notifications/read-all`, {
      method: "PATCH",
    }),

  streamUrl: () => `${API_BASE}/notifications/stream`,

  pushPublicKey: () =>
    request<{ publicKey: string | null }>(
      `${API_BASE}/notifications/push/public-key`,
    ),

  subscribePush: (subscription: {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  }) =>
    request<{ id: string; endpoint: string }>(
      `${API_BASE}/notifications/push/subscribe`,
      { method: "POST", body: JSON.stringify(subscription) },
    ),

  unsubscribePush: (endpoint: string) =>
    request<{ removed: boolean }>(
      `${API_BASE}/notifications/push/subscribe`,
      { method: "DELETE", body: JSON.stringify({ endpoint }) },
    ),
};

export const dashboardApi = {
  admin: () =>
    request<{
      totalEmployees: number;
      totalSubAdmins: number;
      activeEmployees: number;
      pendingTasks: number;
      inProgressTasks: number;
      completedTasks: number;
      blockedTasks: number;
      dailyReportsSubmitted: number;
      dailyReportsPending: number;
      employeeProgress: any[];
      upcomingDeadlines: any[];
      criticalNotifications: any[];
    }>(`${API_BASE}/dashboard/admin`),

  subAdmin: () =>
    request<{
      assignedEmployeeCount: number;
      teamTaskStatistics: any;
      pendingTasks: number;
      completedTasks: number;
      blockedTasks: number;
      dailyReportsSubmitted: number;
      dailyReportsPending: number;
      employeeProgress: any[];
      upcomingDeadlines: any[];
    }>(`${API_BASE}/dashboard/sub-admin`),

  employee: () =>
    request<{
      myTasks: number;
      todaysPriorities: any[];
      pendingTasks: number;
      completedTasks: number;
      blockedTasks: number;
      dailyReportSubmissionStatus: any;
      upcomingDeadlines: any[];
      recentNotifications: any[];
    }>(`${API_BASE}/dashboard/employee`),
};

/* ------------------------------------------------------------------ */
/* Calendar                                                           */
/* ------------------------------------------------------------------ */

export type CalendarView = "month" | "week" | "day";

export interface CalendarEntry {
  kind: "TASK" | "PLANNED_WORK" | "REPORT_REMINDER" | "EVENT";
  id: string;
  title: string;
  date: string;
  start?: string | null;
  due?: string | null;
  completedAt?: string | null;
  status?: string | null;
  priority?: string | null;
  assignee?: { id: string; email: string } | null;
  taskIdentifier?: string | null;
  reportId?: string | null;
  href: string;
  overdue?: boolean;
  eventId?: string | null;
  description?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  allDay?: boolean;
  category?: string | null;
  location?: string | null;
  visibility?: string | null;
  canEdit?: boolean;
  canDelete?: boolean;
}

export interface CalendarFilters {
  view?: CalendarView;
  date?: string;
  startDate?: string;
  endDate?: string;
  assigneeId?: string;
  subAdminId?: string;
  status?: string;
  priority?: string;
}

export interface CalendarResponse {
  range: { start: string; end: string };
  entries: CalendarEntry[];
  upcoming: CalendarEntry[];
  summary: {
    totalTasks: number;
    completed: number;
    overdue: number;
    dueToday: number;
  };
}

export interface WorkloadEmployee {
  userId: string;
  email: string;
  openTasks: number;
  effortHours: number;
  peakDay: { date: string; taskCount: number; effortHours: number } | null;
  overloaded: boolean;
  overlapping: Array<{ taskIds: [string, string]; titles: [string, string] }>;
}

export interface WorkloadResponse {
  range: { start: string; end: string };
  employees: WorkloadEmployee[];
}

function calendarQuery(params?: CalendarFilters): string {
  const qs = new URLSearchParams();
  if (params?.view) qs.set("view", params.view);
  if (params?.date) qs.set("date", params.date);
  if (params?.startDate) qs.set("startDate", params.startDate);
  if (params?.endDate) qs.set("endDate", params.endDate);
  if (params?.assigneeId) qs.set("assigneeId", params.assigneeId);
  if (params?.subAdminId) qs.set("subAdminId", params.subAdminId);
  if (params?.status) qs.set("status", params.status);
  if (params?.priority) qs.set("priority", params.priority);
  return qs.toString();
}

export const calendarApi = {
  list: (params?: CalendarFilters) =>
    request<CalendarResponse>(`${API_BASE}/calendar?${calendarQuery(params)}`),

  workload: (
    params?: Pick<
      CalendarFilters,
      "startDate" | "endDate" | "assigneeId" | "subAdminId"
    >,
  ) => request<WorkloadResponse>(`${API_BASE}/calendar/workload?${calendarQuery(params)}`),

  schedule: (
    taskId: string,
    data: { startDate?: string | null; dueDate?: string | null },
  ) =>
    request<any>(`${API_BASE}/calendar/tasks/${taskId}/schedule`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
};

export interface CalendarEventItem {
  id: string;
  title: string;
  description: string | null;
  eventDate: string;
  startTime: string | null;
  endTime: string | null;
  allDay: boolean;
  category: "MEETING" | "DEADLINE" | "WORK" | "REMINDER" | "PERSONAL" | "OTHER";
  location: string | null;
  visibility: "PERSONAL" | "TEAM" | "ORGANIZATION";
  subAdminId: string | null;
  createdById: string;
  createdBy: { id: string; email: string; role: string } | null;
  createdAt: string;
  updatedAt: string;
  canEdit: boolean;
  canDelete: boolean;
}

export const calendarEventsApi = {
  list: (startDate: string, endDate: string) =>
    request<{ events: CalendarEventItem[] }>(
      `${API_BASE}/calendar/events?startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`,
    ),

  get: (id: string) =>
    request<CalendarEventItem>(`${API_BASE}/calendar/events/${id}`),

  create: (data: {
    title: string;
    description?: string | null;
    eventDate: string;
    startTime?: string | null;
    endTime?: string | null;
    allDay?: boolean;
    category?: string;
    location?: string | null;
    visibility?: string;
  }) =>
    request<CalendarEventItem>(`${API_BASE}/calendar/events`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  update: (
    id: string,
    data: {
      title?: string;
      description?: string | null;
      eventDate?: string;
      startTime?: string | null;
      endTime?: string | null;
      allDay?: boolean;
      category?: string;
      location?: string | null;
      visibility?: string;
    },
  ) =>
    request<CalendarEventItem>(`${API_BASE}/calendar/events/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  remove: (id: string) =>
    request<{ deleted: boolean; id: string }>(
      `${API_BASE}/calendar/events/${id}`,
      { method: "DELETE" },
    ),
};

/* ------------------------------------------------------------------ */
/* Reports                                                            */
/* ------------------------------------------------------------------ */

export interface ReportFilters {
  startDate?: string;
  endDate?: string;
  assigneeId?: string;
  subAdminId?: string;
  status?: string;
  priority?: string;
}

export interface ReportEmployeeRow {
  userId: string;
  email: string;
  assigned: number;
  completed: number;
  pending: number;
  blocked: number;
  overdue: number;
  effortHours: number;
  reportsSubmitted: number;
  reportsDraft: number;
  complianceRate: number;
}

export interface ReportOverview {
  scope: "org" | "team" | "me";
  range: { start: string; end: string };
  summary: {
    totalTasks: number;
    completed: number;
    pending: number;
    inProgress: number;
    blocked: number;
    overdue: number;
    completionRate: number;
  };
  byStatus: { status: string; count: number }[];
  byPriority: { priority: string; count: number }[];
  employees: ReportEmployeeRow[];
  subAdmins: {
    subAdminId: string;
    email: string;
    teamSize: number;
    tasks: number;
    completed: number;
    blocked: number;
    reportsSubmitted: number;
  }[];
  blockedTasks: {
    id: string;
    taskIdentifier: string;
    title: string;
    assignee: string | null;
    reason: string | null;
    blockedSince: string | null;
  }[];
  overdueTasks: {
    id: string;
    taskIdentifier: string;
    title: string;
    assignee: string | null;
    dueDate: string | null;
    priority: string;
  }[];
  completionTrend: { date: string; completed: number; created: number }[];
  reportTrend: { date: string; submitted: number; draft: number }[];
  reportingHistory: {
    id: string;
    date: string;
    employee: string | null;
    status: string;
    submittedAt: string | null;
  }[];
  upcomingDeadlines: {
    id: string;
    title: string;
    assignee: string | null;
    dueDate: string | null;
  }[];
}

export interface ReportAnalytics {
  taskDistribution: { name: string; value: number }[];
  completionTrends: { date: string; completed: number; created: number }[];
  employeeWorkload: {
    email: string;
    openTasks: number;
    effortHours: number;
    blocked: number;
  }[];
  priorityDistribution: { name: string; value: number }[];
  reportSubmissionTrends: { date: string; submitted: number; draft: number }[];
  contextNote: string;
}

function reportsQuery(params?: ReportFilters): string {
  const qs = new URLSearchParams();
  if (params?.startDate) qs.set("startDate", params.startDate);
  if (params?.endDate) qs.set("endDate", params.endDate);
  if (params?.assigneeId) qs.set("assigneeId", params.assigneeId);
  if (params?.subAdminId) qs.set("subAdminId", params.subAdminId);
  if (params?.status) qs.set("status", params.status);
  if (params?.priority) qs.set("priority", params.priority);
  return qs.toString();
}

export const reportsApi = {
  overview: (params?: ReportFilters) =>
    request<ReportOverview>(`${API_BASE}/reports/overview?${reportsQuery(params)}`),

  analytics: (params?: ReportFilters) =>
    request<ReportAnalytics>(
      `${API_BASE}/reports/analytics?${reportsQuery(params)}`,
    ),

  download: async (type: string, params?: ReportFilters): Promise<void> => {
    const qs = new URLSearchParams(reportsQuery(params));
    qs.set("type", type);
    const res = await fetch(`${API_BASE}/reports/export?${qs.toString()}`, {
      credentials: "include",
    });
    if (!res.ok) {
      let message = `Export failed: ${res.status}`;
      try {
        const body = (await res.json()) as ApiErrorResponse;
        message = body.error?.message || message;
      } catch {
        // ignore parse errors
      }
      throw new ApiError(message, "EXPORT_ERROR");
    }
    const blob = await res.blob();
    const disposition = res.headers.get("Content-Disposition") ?? "";
    const match = /filename="?([^";]+)"?/.exec(disposition);
    const filename = match?.[1] ?? `erp-${type}.xlsx`;
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
};

/* ------------------------------------------------------------------ */
/* Profile, settings, audit, announcements                            */
/* ------------------------------------------------------------------ */

export interface NotificationPreferences {
  email?: boolean;
  inApp?: boolean;
  push?: boolean;
}

export interface ProfileInfo {
  id: string;
  email: string;
  role: Role;
  isActive: boolean;
  avatarUrl: string | null;
  notificationPreferences: NotificationPreferences | null;
  createdAt: string;
  lastLoginAt: string | null;
  employeeProfile?: {
    employeeId: string;
    department: string | null;
    hireDate: string | null;
    subAdmin?: { id: string; email: string } | null;
    reportingManager?: { id: string; email: string } | null;
  } | null;
}

export const profileApi = {
  get: () => request<ProfileInfo>(`${API_BASE}/profile`),
  update: (data: {
    avatarUrl?: string | null;
    notificationPreferences?: NotificationPreferences;
  }) =>
    request<ProfileInfo>(`${API_BASE}/profile`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
};

export interface SystemSetting {
  key: string;
  category: string;
  value: unknown;
}

export const settingsApi = {
  getAll: () => request<{ settings: SystemSetting[] }>(`${API_BASE}/settings`),
  update: (values: Record<string, unknown>) =>
    request<{ settings: SystemSetting[] }>(`${API_BASE}/settings`, {
      method: "PATCH",
      body: JSON.stringify({ values }),
    }),
};

export interface AuditLogItem {
  id: string;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  actor?: { id: string; email: string; role: string } | null;
}

export const auditApi = {
  list: (params?: {
    entityType?: string;
    action?: string;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.entityType) qs.set("entityType", params.entityType);
    if (params?.action) qs.set("action", params.action);
    if (params?.startDate) qs.set("startDate", params.startDate);
    if (params?.endDate) qs.set("endDate", params.endDate);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.limit) qs.set("limit", String(params.limit));
    return request<{
      auditLogs: AuditLogItem[];
      total: number;
      page: number;
      limit: number;
    }>(`${API_BASE}/audit-logs?${qs.toString()}`);
  },
};

export interface Announcement {
  id: string;
  title: string;
  description: string;
  audience: string;
  priority: string;
  publishAt: string;
  expiresAt: string | null;
  createdById: string;
  createdBy?: { id: string; email: string; role: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface AnnouncementInput {
  title: string;
  description: string;
  audience?: string;
  priority?: string;
  publishAt?: string;
  expiresAt?: string | null;
}

export const announcementsApi = {
  list: () =>
    request<{ announcements: Announcement[]; canManage: boolean }>(
      `${API_BASE}/announcements`,
    ),
  create: (data: AnnouncementInput) =>
    request<Announcement>(`${API_BASE}/announcements`, {
      method: "POST",
      body: JSON.stringify(data),
    }),
  update: (id: string, data: Partial<AnnouncementInput>) =>
    request<Announcement>(`${API_BASE}/announcements/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  remove: (id: string) =>
    request<{ removed: boolean }>(`${API_BASE}/announcements/${id}`, {
      method: "DELETE",
    }),
};

export interface ProjectItem {
  id: string;
  projectIdentifier: string;
  name: string;
  description?: string | null;
  status: "PLANNING" | "ACTIVE" | "ON_HOLD" | "COMPLETED" | "ARCHIVED";
  priority: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  startDate?: string | null;
  dueDate?: string | null;
  completedAt?: string | null;
  archivedAt?: string | null;
  ownerId: string;
  createdById: string;
  owner?: { id: string; email: string; role: string };
  createdBy?: { id: string; email: string; role: string };
  members?: Array<{
    id: string;
    userId: string;
    role: string;
    user: { id: string; email: string; role: string; isActive?: boolean };
  }>;
  tasks?: any[];
  stats?: {
    totalTasks: number;
    completedTasks: number;
    blockedTasks: number;
    activeTasks: number;
    progress: number;
  };
  _count?: { members: number; tasks: number };
  createdAt: string;
  updatedAt: string;
}

export const projectsApi = {
  list: (params?: { status?: string; priority?: string; search?: string; page?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.priority) qs.set("priority", params.priority);
    if (params?.search) qs.set("search", params.search);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.limit) qs.set("limit", String(params.limit));
    return request<{ projects: ProjectItem[]; total: number; page: number; limit: number }>(
      `${API_BASE}/projects?${qs.toString()}`,
    );
  },
  get: (id: string) => request<ProjectItem>(`${API_BASE}/projects/${id}`),
  create: (data: {
    name: string;
    description?: string;
    status?: string;
    priority?: string;
    startDate?: string | null;
    dueDate?: string | null;
    ownerId?: string;
    memberIds?: string[];
  }) =>
    request<ProjectItem>(`${API_BASE}/projects`, {
      method: "POST",
      body: JSON.stringify(data),
    }),
  update: (id: string, data: Record<string, any>) =>
    request<ProjectItem>(`${API_BASE}/projects/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  addMembers: (id: string, userIds: string[]) =>
    request<ProjectItem>(`${API_BASE}/projects/${id}/members`, {
      method: "POST",
      body: JSON.stringify({ userIds }),
    }),
  removeMember: (id: string, userId: string) =>
    request<{ removed: boolean }>(`${API_BASE}/projects/${id}/members/${userId}`, {
      method: "DELETE",
    }),
  remove: (id: string) =>
    request<{ deleted: boolean }>(`${API_BASE}/projects/${id}`, {
      method: "DELETE",
    }),
};

export interface SubtaskItem {
  id: string;
  subtaskIdentifier: string;
  taskId: string;
  title: string;
  description?: string | null;
  status: "TODO" | "IN_PROGRESS" | "BLOCKED" | "COMPLETED";
  priority: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  difficultyGrade?: "A" | "B" | "C" | "D" | "E" | null;
  startDate?: string | null;
  dueDate?: string | null;
  completedAt?: string | null;
  assigneeId: string;
  assignee?: { id: string; email: string; role: string };
  createdBy?: { id: string; email: string; role: string };
  _count?: { comments: number };
  createdAt: string;
  updatedAt: string;
}

export const subtasksApi = {
  listByTask: (taskId: string) =>
    request<SubtaskItem[]>(`${API_BASE}/tasks/${taskId}/subtasks`),
  create: (taskId: string, data: Record<string, any>) =>
    request<SubtaskItem>(`${API_BASE}/tasks/${taskId}/subtasks`, {
      method: "POST",
      body: JSON.stringify(data),
    }),
  update: (id: string, data: Record<string, any>) =>
    request<SubtaskItem>(`${API_BASE}/subtasks/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  updateStatus: (id: string, status: string) =>
    request<SubtaskItem>(`${API_BASE}/subtasks/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
  getComments: (id: string) =>
    request<any[]>(`${API_BASE}/subtasks/${id}/comments`),
  addComment: (id: string, content: string) =>
    request<any>(`${API_BASE}/subtasks/${id}/comments`, {
      method: "POST",
      body: JSON.stringify({ content }),
    }),
  remove: (id: string) =>
    request<{ id: string }>(`${API_BASE}/subtasks/${id}`, {
      method: "DELETE",
    }),
};

export interface WorkloadAssessmentResponse {
  employeeId: string;
  email: string;
  role: Role;
  department: string | null;
  activeProjectsCount: number;
  activeTasksCount: number;
  activeSubtasksCount: number;
  actionableScore: number;
  blockedScore: number;
  totalScore: number;
  level: "NORMAL" | "HIGH" | "OVERLOADED";
  overdueCount: number;
  blockedCount: number;
  upcomingDeadlinesCount: number;
  newWorkWeight: number;
  projectedScore: number;
  projectedLevel: "NORMAL" | "HIGH" | "OVERLOADED";
  warningRequired: boolean;
  overloadWarning: boolean;
  warningMessage: string | null;
  thresholds: { normalMax: number; highMax: number };
}

export const workloadApi = {
  getConfig: () =>
    request<{
      gradeWeights: Record<string, number>;
      gradeLabels: Record<string, string>;
      thresholds: { normalMax: number; highMax: number };
    }>(`${API_BASE}/workload/config`),
  assess: (params: {
    assigneeId: string;
    difficultyGrade?: string | null;
    excludeTaskId?: string;
    excludeSubtaskId?: string;
  }) => {
    const qs = new URLSearchParams({ assigneeId: params.assigneeId });
    if (params.difficultyGrade) qs.set("difficultyGrade", params.difficultyGrade);
    if (params.excludeTaskId) qs.set("excludeTaskId", params.excludeTaskId);
    if (params.excludeSubtaskId) qs.set("excludeSubtaskId", params.excludeSubtaskId);
    return request<WorkloadAssessmentResponse>(`${API_BASE}/workload/assess?${qs.toString()}`);
  },
  getOverview: () =>
    request<{
      config: {
        gradeWeights: Record<string, number>;
        gradeLabels: Record<string, string>;
        thresholds: { normalMax: number; highMax: number };
      };
      employees: Array<
        Omit<
          WorkloadAssessmentResponse,
          | "newWorkWeight"
          | "projectedScore"
          | "projectedLevel"
          | "warningRequired"
          | "overloadWarning"
          | "warningMessage"
          | "thresholds"
        >
      >;
      summary: {
        totalEmployees: number;
        normalCount: number;
        highCount: number;
        overloadedCount: number;
      };
    }>(`${API_BASE}/workload/overview`),
};
