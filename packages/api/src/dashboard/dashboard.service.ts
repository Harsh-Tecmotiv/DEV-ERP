import {
  Injectable,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { WorkloadService } from "../workload/workload.service";
import { Role, TaskStatus, DailyReportStatus, ProjectStatus } from "@erp/shared";

interface CurrentUser {
  id: string;
  email: string;
  role: Role;
  isActive: boolean;
}

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly workloadService?: WorkloadService,
  ) {}

  async getAdminStats() {
    const [
      totalUsers,
      totalEmployees,
      totalSubAdmins,
      activeEmployees,
      totalTasks,
      pendingTasks,
      inProgressTasks,
      completedTasks,
      blockedTasks,
      submittedReports,
      draftReports,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { role: Role.EMPLOYEE } }),
      this.prisma.user.count({ where: { role: Role.SUB_ADMIN } }),
      this.prisma.user.count({ where: { role: Role.EMPLOYEE, isActive: true } }),
      this.prisma.task.count(),
      this.prisma.task.count({ where: { status: TaskStatus.TODO } }),
      this.prisma.task.count({ where: { status: TaskStatus.IN_PROGRESS } }),
      this.prisma.task.count({ where: { status: TaskStatus.COMPLETED } }),
      this.prisma.task.count({ where: { status: TaskStatus.BLOCKED } }),
      this.prisma.dailyReport.count({ where: { status: DailyReportStatus.SUBMITTED } }),
      this.prisma.dailyReport.count({ where: { status: DailyReportStatus.DRAFT } }),
    ]);

    // Employee-wise progress
    const employeeProgress = await this.prisma.user.findMany({
      where: { role: Role.EMPLOYEE, isActive: true },
      include: {
        _count: {
          select: {
            assignedTasks: true,
            dailyReports: true,
          },
        },
      },
      take: 10,
    });

    // Upcoming deadlines (tasks due in next 7 days, not completed)
    const sevenDaysFromNow = new Date();
    sevenDaysFromNow.setDate(sevenDaysFromNow.getDate() + 7);

    const upcomingDeadlines = await this.prisma.task.findMany({
      where: {
        status: { not: TaskStatus.COMPLETED },
        dueDate: {
          gte: new Date(),
          lte: sevenDaysFromNow,
        },
      },
      include: {
        assignee: { select: { id: true, email: true } },
      },
      orderBy: { dueDate: "asc" },
      take: 10,
    });

    let projectStats = {
      total: 0,
      planning: 0,
      active: 0,
      onHold: 0,
      completed: 0,
    };
    let overdueTasks = 0;
    let workloadOverview: any = null;

    if (typeof this.prisma.project?.findMany === "function") {
      const projects = await this.prisma.project.findMany({
        where: { status: { not: ProjectStatus.ARCHIVED } },
        select: { status: true },
      });
      projectStats = {
        total: projects.length,
        planning: projects.filter((p) => p.status === ProjectStatus.PLANNING).length,
        active: projects.filter((p) => p.status === ProjectStatus.ACTIVE).length,
        onHold: projects.filter((p) => p.status === ProjectStatus.ON_HOLD).length,
        completed: projects.filter((p) => p.status === ProjectStatus.COMPLETED).length,
      };
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      overdueTasks = await this.prisma.task.count({
        where: {
          status: { not: TaskStatus.COMPLETED },
          dueDate: { lt: todayStart },
        },
      });
    }

    if (this.workloadService) {
      workloadOverview = await this.workloadService.getOverview({
        id: "system",
        email: "admin",
        role: Role.ADMIN,
      });
    }

    return {
      totalEmployees,
      totalSubAdmins,
      activeEmployees,
      totalTasks,
      pendingTasks,
      inProgressTasks,
      completedTasks,
      blockedTasks,
      overdueTasks,
      projectStats,
      workloadOverview,
      dailyReportsSubmitted: submittedReports,
      dailyReportsPending: draftReports,
      employeeProgress: employeeProgress.map((e) => ({
        id: e.id,
        name: e.email,
        tasksAssigned: e._count.assignedTasks,
        reportsSubmitted: e._count.dailyReports,
      })),
      upcomingDeadlines: upcomingDeadlines.map((t) => ({
        id: t.id,
        title: t.title,
        assignee: t.assignee.email,
        dueDate: t.dueDate,
      })),
      criticalNotifications: [], // populated below
    };
  }

  async getSubAdminStats(subAdminId: string) {
    // Team members (assigned via subAdminId or reportingManagerId)
    const teamProfiles = await this.prisma.employeeProfile.findMany({
      where: {
        OR: [{ subAdminId }, { reportingManagerId: subAdminId }],
      },
      include: { user: true },
    });
    const teamUserIds = teamProfiles.map((p) => p.userId);

    const [
      assignedEmployeeCount,
      totalTeamTasks,
      pendingTasks,
      inProgressTasks,
      completedTasks,
      blockedTasks,
      submittedReports,
      draftReports,
    ] = await Promise.all([
      teamProfiles.length,
      this.prisma.task.count({ where: { assigneeId: { in: teamUserIds } } }),
      this.prisma.task.count({
        where: { assigneeId: { in: teamUserIds }, status: TaskStatus.TODO },
      }),
      this.prisma.task.count({
        where: { assigneeId: { in: teamUserIds }, status: TaskStatus.IN_PROGRESS },
      }),
      this.prisma.task.count({
        where: { assigneeId: { in: teamUserIds }, status: TaskStatus.COMPLETED },
      }),
      this.prisma.task.count({
        where: { assigneeId: { in: teamUserIds }, status: TaskStatus.BLOCKED },
      }),
      this.prisma.dailyReport.count({
        where: { userId: { in: teamUserIds }, status: DailyReportStatus.SUBMITTED },
      }),
      this.prisma.dailyReport.count({
        where: { userId: { in: teamUserIds }, status: DailyReportStatus.DRAFT },
      }),
    ]);

    // Employee-wise progress for team
    const employeeProgress = await this.prisma.user.findMany({
      where: { id: { in: teamUserIds }, isActive: true },
      include: {
        _count: {
          select: { assignedTasks: true, dailyReports: true },
        },
      },
    });

    // Upcoming deadlines for team
    const sevenDaysFromNow = new Date();
    sevenDaysFromNow.setDate(sevenDaysFromNow.getDate() + 7);

    const upcomingDeadlines = await this.prisma.task.findMany({
      where: {
        assigneeId: { in: teamUserIds },
        status: { not: TaskStatus.COMPLETED },
        dueDate: {
          gte: new Date(),
          lte: sevenDaysFromNow,
        },
      },
      include: { assignee: { select: { id: true, email: true } } },
      orderBy: { dueDate: "asc" },
      take: 10,
    });

    let projectStats = { total: 0, active: 0, completed: 0, onHold: 0 };
    let subtaskStats = { total: 0, completed: 0, blocked: 0 };
    let overdueTasks = 0;
    let workloadOverview: any = null;

    if (typeof this.prisma.project?.findMany === "function") {
      const teamProjects = await this.prisma.project.findMany({
        where: {
          status: { not: ProjectStatus.ARCHIVED },
          OR: [
            { ownerId: subAdminId },
            { createdById: subAdminId },
            { members: { some: { userId: { in: [subAdminId, ...teamUserIds] } } } },
          ],
        },
        select: { status: true },
      });
      projectStats = {
        total: teamProjects.length,
        active: teamProjects.filter((p) => p.status === ProjectStatus.ACTIVE).length,
        completed: teamProjects.filter((p) => p.status === ProjectStatus.COMPLETED).length,
        onHold: teamProjects.filter((p) => p.status === ProjectStatus.ON_HOLD).length,
      };
    }

    if (typeof this.prisma.subtask?.findMany === "function") {
      const teamSubtasks = await this.prisma.subtask.findMany({
        where: { assigneeId: { in: teamUserIds } },
        select: { status: true },
      });
      subtaskStats = {
        total: teamSubtasks.length,
        completed: teamSubtasks.filter((s) => s.status === TaskStatus.COMPLETED).length,
        blocked: teamSubtasks.filter((s) => s.status === TaskStatus.BLOCKED).length,
      };
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      overdueTasks = await this.prisma.task.count({
        where: {
          assigneeId: { in: teamUserIds },
          status: { not: TaskStatus.COMPLETED },
          dueDate: { lt: todayStart },
        },
      });
    }

    if (this.workloadService) {
      workloadOverview = await this.workloadService.getOverview({
        id: subAdminId,
        email: "subadmin",
        role: Role.SUB_ADMIN,
      });
    }

    return {
      assignedEmployeeCount,
      projectStats,
      subtaskStats,
      overdueTasks,
      workloadOverview,
      teamTaskStatistics: {
        total: totalTeamTasks,
        pending: pendingTasks,
        inProgress: inProgressTasks,
        completed: completedTasks,
        blocked: blockedTasks,
      },
      pendingTasks,
      completedTasks,
      blockedTasks,
      dailyReportsSubmitted: submittedReports,
      dailyReportsPending: draftReports,
      employeeProgress: employeeProgress.map((e) => ({
        id: e.id,
        name: e.email,
        tasksAssigned: e._count.assignedTasks,
        reportsSubmitted: e._count.dailyReports,
      })),
      upcomingDeadlines: upcomingDeadlines.map((t) => ({
        id: t.id,
        title: t.title,
        assignee: t.assignee.email,
        dueDate: t.dueDate,
      })),
    };
  }

  async getEmployeeStats(employeeId: string) {
    const [
      myTasks,
      pendingTasks,
      inProgressTasks,
      completedTasks,
      blockedTasks,
      submittedReports,
      draftReports,
    ] = await Promise.all([
      this.prisma.task.count({ where: { assigneeId: employeeId } }),
      this.prisma.task.count({
        where: { assigneeId: employeeId, status: TaskStatus.TODO },
      }),
      this.prisma.task.count({
        where: { assigneeId: employeeId, status: TaskStatus.IN_PROGRESS },
      }),
      this.prisma.task.count({
        where: { assigneeId: employeeId, status: TaskStatus.COMPLETED },
      }),
      this.prisma.task.count({
        where: { assigneeId: employeeId, status: TaskStatus.BLOCKED },
      }),
      this.prisma.dailyReport.count({
        where: { userId: employeeId, status: DailyReportStatus.SUBMITTED },
      }),
      this.prisma.dailyReport.count({
        where: { userId: employeeId, status: DailyReportStatus.DRAFT },
      }),
    ]);

    // Today's priorities (in-progress or todo tasks, due soon)
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const todaysPriorities = await this.prisma.task.findMany({
      where: {
        assigneeId: employeeId,
        status: { not: TaskStatus.COMPLETED },
        dueDate: { gte: today, lte: tomorrow },
      },
      orderBy: { dueDate: "asc" },
      take: 5,
    });

    // Upcoming deadlines
    const sevenDaysFromNow = new Date();
    sevenDaysFromNow.setDate(sevenDaysFromNow.getDate() + 7);

    const upcomingDeadlines = await this.prisma.task.findMany({
      where: {
        assigneeId: employeeId,
        status: { not: TaskStatus.COMPLETED },
        dueDate: {
          gte: new Date(),
          lte: sevenDaysFromNow,
        },
      },
      orderBy: { dueDate: "asc" },
      take: 10,
    });

    // Recent notifications (mocked from recent activity)
    const recentReports = await this.prisma.dailyReport.findMany({
      where: { userId: employeeId },
      orderBy: { updatedAt: "desc" },
      take: 5,
    });

    let myProjects: Array<{
      id: string;
      projectIdentifier: string;
      name: string;
      status: string;
      dueDate: Date | null;
    }> = [];
    let mySubtasks: Array<{
      id: string;
      subtaskIdentifier: string;
      title: string;
      status: string;
      priority: string;
      dueDate: Date | null;
      taskId: string;
      taskTitle: string;
    }> = [];

    if (typeof this.prisma.project?.findMany === "function") {
      myProjects = await this.prisma.project.findMany({
        where: {
          status: { notIn: [ProjectStatus.ARCHIVED, ProjectStatus.COMPLETED] },
          OR: [
            { members: { some: { userId: employeeId } } },
            { tasks: { some: { assigneeId: employeeId } } },
            { tasks: { some: { subtasks: { some: { assigneeId: employeeId } } } } },
          ],
        },
        select: {
          id: true,
          projectIdentifier: true,
          name: true,
          status: true,
          dueDate: true,
        },
        orderBy: { updatedAt: "desc" },
        take: 10,
      });
    }

    if (typeof this.prisma.subtask?.findMany === "function") {
      const subs = await this.prisma.subtask.findMany({
        where: {
          assigneeId: employeeId,
          status: { not: TaskStatus.COMPLETED },
        },
        select: {
          id: true,
          subtaskIdentifier: true,
          title: true,
          status: true,
          priority: true,
          dueDate: true,
          taskId: true,
          task: { select: { title: true } },
        },
        orderBy: { dueDate: "asc" },
        take: 15,
      });
      mySubtasks = subs.map((s) => ({
        id: s.id,
        subtaskIdentifier: s.subtaskIdentifier,
        title: s.title,
        status: s.status,
        priority: s.priority,
        dueDate: s.dueDate,
        taskId: s.taskId,
        taskTitle: s.task.title,
      }));
    }

    return {
      myTasks,
      myProjects,
      mySubtasks,
      todaysPriorities: todaysPriorities.map((t) => ({
        id: t.id,
        title: t.title,
        status: t.status,
        dueDate: t.dueDate,
      })),
      pendingTasks,
      completedTasks,
      blockedTasks,
      dailyReportSubmissionStatus: {
        submitted: submittedReports,
        draft: draftReports,
      },
      upcomingDeadlines: upcomingDeadlines.map((t) => ({
        id: t.id,
        title: t.title,
        dueDate: t.dueDate,
      })),
      recentNotifications: recentReports.map((r) => ({
        id: r.id,
        title: "Daily report submitted",
        message: (r.content || "").substring(0, 100),
        createdAt: r.createdAt,
        read: false,
      })),
    };
  }
}
