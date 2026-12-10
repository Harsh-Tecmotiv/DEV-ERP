import {
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { Role, TaskStatus, DailyReportStatus } from "@erp/shared";

interface CurrentUser {
  id: string;
  email: string;
  role: Role;
  isActive: boolean;
}

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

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

    return {
      totalEmployees,
      totalSubAdmins,
      activeEmployees,
      pendingTasks,
      inProgressTasks,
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
      criticalNotifications: [], // populated below
    };
  }

  async getSubAdminStats(subAdminId: string) {
    // Team members
    const teamProfiles = await this.prisma.employeeProfile.findMany({
      where: { subAdminId },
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

    return {
      assignedEmployeeCount,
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

    return {
      myTasks,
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
