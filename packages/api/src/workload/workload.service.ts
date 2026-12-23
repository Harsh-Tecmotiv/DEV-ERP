import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { DEFAULT_DIFFICULTY_LABELS, DEFAULT_DIFFICULTY_WEIGHTS, DEFAULT_WORKLOAD_THRESHOLDS, DifficultyGrade, ProjectStatus, Role, TaskStatus, WorkloadLevel, addDays } from "@erp/shared";
import { orgClock } from "../common/org-time";
import { PrismaService } from "../prisma/prisma.service";
import { getSubAdminTeamIds } from "../projects/project-access.helper";

interface CurrentUser {
  id: string;
  email: string;
  role: Role;
}

export interface WorkloadConfig {
  gradeWeights: Record<DifficultyGrade, number>;
  gradeLabels: Record<DifficultyGrade, string>;
  thresholds: { normalMax: number; highMax: number };
}

export interface EmployeeWorkloadSummary {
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
  level: WorkloadLevel;
  overdueCount: number;
  blockedCount: number;
  upcomingDeadlinesCount: number;
}

export interface WorkloadAssessment extends EmployeeWorkloadSummary {
  newWorkWeight: number;
  projectedScore: number;
  projectedLevel: WorkloadLevel;
  warningRequired: boolean;
  overloadWarning: boolean;
  warningMessage: string | null;
  thresholds: { normalMax: number; highMax: number };
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

@Injectable()
export class WorkloadService {
  constructor(private readonly prisma: PrismaService) {}

  async getConfig(): Promise<WorkloadConfig> {
    const rows = await this.prisma.systemSetting.findMany({
      where: {
        key: {
          in: [
            "workload.gradeWeights",
            "workload.gradeLabels",
            "workload.thresholds",
          ],
        },
      },
    });
    const map = new Map(rows.map((r) => [r.key, r.value as any]));

    return {
      gradeWeights: {
        ...DEFAULT_DIFFICULTY_WEIGHTS,
        ...(map.get("workload.gradeWeights") ?? {}),
      },
      gradeLabels: {
        ...DEFAULT_DIFFICULTY_LABELS,
        ...(map.get("workload.gradeLabels") ?? {}),
      },
      thresholds: {
        ...DEFAULT_WORKLOAD_THRESHOLDS,
        ...(map.get("workload.thresholds") ?? {}),
      },
    };
  }

  categorize(
    score: number,
    thresholds: { normalMax: number; highMax: number },
  ): WorkloadLevel {
    if (score <= thresholds.normalMax) return WorkloadLevel.NORMAL;
    if (score <= thresholds.highMax) return WorkloadLevel.HIGH;
    return WorkloadLevel.OVERLOADED;
  }

  private async calculateForUserIds(
    userIds: string[],
    config: WorkloadConfig,
    exclude?: { taskId?: string; subtaskId?: string },
  ): Promise<Map<string, EmployeeWorkloadSummary>> {
    const result = new Map<string, EmployeeWorkloadSummary>();
    if (userIds.length === 0) return result;

    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds }, isActive: true },
      select: {
        id: true,
        email: true,
        role: true,
        employeeProfile: { select: { department: true } },
      },
      orderBy: { email: "asc" },
    });

    const { today: todayStart } = await orgClock(this.prisma);
    const next7Days = addDays(todayStart, 7);

    const activeProjectFilter = {
      status: {
        notIn: [ProjectStatus.COMPLETED, ProjectStatus.ARCHIVED],
      },
    };

    const [tasks, subtasks] = await Promise.all([
      this.prisma.task.findMany({
        where: {
          assigneeId: { in: userIds },
          status: { not: TaskStatus.COMPLETED },
          project: activeProjectFilter,
          ...(exclude?.taskId ? { id: { not: exclude.taskId } } : {}),
        },
        select: {
          id: true,
          assigneeId: true,
          projectId: true,
          status: true,
          difficultyGrade: true,
          dueDate: true,
          subtasks: {
            where: { status: { not: TaskStatus.COMPLETED } },
            select: { id: true },
          },
        },
      }),
      this.prisma.subtask.findMany({
        where: {
          assigneeId: { in: userIds },
          status: { not: TaskStatus.COMPLETED },
          task: {
            status: { not: TaskStatus.COMPLETED },
            project: activeProjectFilter,
          },
          ...(exclude?.subtaskId ? { id: { not: exclude.subtaskId } } : {}),
        },
        select: {
          id: true,
          assigneeId: true,
          status: true,
          difficultyGrade: true,
          dueDate: true,
          task: {
            select: {
              id: true,
              projectId: true,
              difficultyGrade: true,
              // All siblings: a share must not grow as the others are completed
              subtasks: { select: { id: true } },
            },
          },
        },
      }),
    ]);

    for (const user of users) {
      const userTasks = tasks.filter((t) => t.assigneeId === user.id);
      const userSubtasks = subtasks.filter((s) => s.assigneeId === user.id);

      const projectIds = new Set<string>();
      let actionableScore = 0;
      let blockedScore = 0;
      let overdueCount = 0;
      let blockedCount = 0;
      let upcomingDeadlinesCount = 0;

      for (const task of userTasks) {
        projectIds.add(task.projectId);
        if (task.status === TaskStatus.BLOCKED) blockedCount += 1;
        if (task.dueDate) {
          if (task.dueDate < todayStart) overdueCount += 1;
          else if (task.dueDate <= next7Days) upcomingDeadlinesCount += 1;
        }

        // Anti-double-counting: only count parent task weight when it has no active subtasks
        if (task.subtasks.length === 0 && task.difficultyGrade) {
          const weight =
            config.gradeWeights[task.difficultyGrade as DifficultyGrade] ?? 0;
          if (task.status === TaskStatus.BLOCKED) {
            blockedScore += weight;
          } else {
            actionableScore += weight;
          }
        }
      }

      for (const sub of userSubtasks) {
        projectIds.add(sub.task.projectId);
        if (sub.status === TaskStatus.BLOCKED) blockedCount += 1;
        if (sub.dueDate) {
          if (sub.dueDate < todayStart) overdueCount += 1;
          else if (sub.dueDate <= next7Days) upcomingDeadlinesCount += 1;
        }

        let weight = 0;
        if (sub.difficultyGrade) {
          weight =
            config.gradeWeights[sub.difficultyGrade as DifficultyGrade] ?? 0;
        } else if (sub.task.difficultyGrade) {
          const parentWeight =
            config.gradeWeights[sub.task.difficultyGrade as DifficultyGrade] ?? 0;
          const siblingCount = Math.max(sub.task.subtasks.length, 1);
          weight = parentWeight / siblingCount;
        }

        if (sub.status === TaskStatus.BLOCKED) {
          blockedScore += weight;
        } else {
          actionableScore += weight;
        }
      }

      const roundedActionable = round1(actionableScore);
      const roundedBlocked = round1(blockedScore);
      const totalScore = round1(roundedActionable + roundedBlocked);

      result.set(user.id, {
        employeeId: user.id,
        email: user.email,
        role: user.role as Role,
        department: user.employeeProfile?.department ?? null,
        activeProjectsCount: projectIds.size,
        activeTasksCount: userTasks.length,
        activeSubtasksCount: userSubtasks.length,
        actionableScore: roundedActionable,
        blockedScore: roundedBlocked,
        totalScore,
        level: this.categorize(totalScore, config.thresholds),
        overdueCount,
        blockedCount,
        upcomingDeadlinesCount,
      });
    }

    return result;
  }

  async assessAssignment(
    assigneeId: string,
    currentUser: CurrentUser,
    options: {
      difficultyGrade?: DifficultyGrade | null;
      excludeTaskId?: string;
      excludeSubtaskId?: string;
      /** How many subtasks split the grade, when it is the parent's. */
      weightShare?: number;
    } = {},
  ): Promise<WorkloadAssessment> {
    if (currentUser.role === Role.EMPLOYEE) {
      throw new ForbiddenException("Workload assessment is restricted to managers");
    }

    if (currentUser.role === Role.SUB_ADMIN) {
      const teamIds = await getSubAdminTeamIds(this.prisma, currentUser.id);
      if (!teamIds.has(assigneeId)) {
        throw new ForbiddenException("Employee is outside your team scope");
      }
    }

    const config = await this.getConfig();
    const map = await this.calculateForUserIds([assigneeId], config, {
      taskId: options.excludeTaskId,
      subtaskId: options.excludeSubtaskId,
    });
    const summary = map.get(assigneeId);
    if (!summary) {
      throw new NotFoundException("Active employee not found");
    }

    const newWorkWeight = options.difficultyGrade
      ? round1(
          (config.gradeWeights[options.difficultyGrade] ?? 0) /
            (options.weightShare ?? 1),
        )
      : 0;
    const projectedScore = round1(summary.totalScore + newWorkWeight);
    const projectedLevel = this.categorize(projectedScore, config.thresholds);
    const warningRequired =
      projectedLevel === WorkloadLevel.HIGH ||
      projectedLevel === WorkloadLevel.OVERLOADED;
    const overloadWarning = projectedLevel === WorkloadLevel.OVERLOADED;

    let warningMessage: string | null = null;
    if (overloadWarning) {
      warningMessage = `Overload warning: ${summary.email} would reach ${projectedScore} points (threshold > ${config.thresholds.highMax}). Consider choosing another employee or confirming override.`;
    } else if (warningRequired) {
      warningMessage = `High workload notice: ${summary.email} would reach ${projectedScore} points (normal limit: ${config.thresholds.normalMax}).`;
    }

    return {
      ...summary,
      newWorkWeight,
      projectedScore,
      projectedLevel,
      warningRequired,
      overloadWarning,
      warningMessage,
      thresholds: config.thresholds,
    };
  }

  async getOverview(currentUser: CurrentUser) {
    if (currentUser.role === Role.EMPLOYEE) {
      throw new ForbiddenException("Workload overview is restricted to managers");
    }

    const config = await this.getConfig();
    let userIds: string[];

    if (currentUser.role === Role.SUB_ADMIN) {
      const teamIds = await getSubAdminTeamIds(this.prisma, currentUser.id);
      teamIds.delete(currentUser.id);
      userIds = [...teamIds];
    } else {
      const employees = await this.prisma.user.findMany({
        where: { role: Role.EMPLOYEE, isActive: true },
        select: { id: true },
        orderBy: { email: "asc" },
      });
      userIds = employees.map((e) => e.id);
    }

    const map = await this.calculateForUserIds(userIds, config);
    const employees = [...map.values()];

    return {
      config,
      employees,
      summary: {
        totalEmployees: employees.length,
        normalCount: employees.filter((e) => e.level === WorkloadLevel.NORMAL).length,
        highCount: employees.filter((e) => e.level === WorkloadLevel.HIGH).length,
        overloadedCount: employees.filter((e) => e.level === WorkloadLevel.OVERLOADED).length,
      },
    };
  }
}
