import { BadRequestException, Injectable } from "@nestjs/common";
import { z } from "zod";
import { PrismaService } from "../prisma/prisma.service";
import {
  DEFAULT_DIFFICULTY_LABELS,
  DEFAULT_DIFFICULTY_WEIGHTS,
  DEFAULT_WORKLOAD_THRESHOLDS,
} from "@erp/shared";

interface SettingDefinition {
  category: string;
  defaultValue: unknown;
  schema: z.ZodTypeAny;
}

export const SETTING_DEFINITIONS: Record<string, SettingDefinition> = {
  "organization.name": {
    category: "Organization",
    defaultValue: "ERP Personnel",
    schema: z.string().min(1),
  },
  "organization.email": {
    category: "Organization",
    defaultValue: "",
    schema: z.string().email().or(z.literal("")),
  },
  "organization.timezone": {
    category: "Organization",
    defaultValue: Intl.DateTimeFormat().resolvedOptions().timeZone,
    schema: z.string().min(1),
  },
  "users.defaultRole": {
    category: "User management",
    defaultValue: "EMPLOYEE",
    schema: z.enum(["SUB_ADMIN", "EMPLOYEE"]),
  },
  "users.allowSubAdminInvites": {
    category: "User management",
    defaultValue: false,
    schema: z.boolean(),
  },
  "notifications.emailEnabled": {
    category: "Notifications",
    defaultValue: true,
    schema: z.boolean(),
  },
  "notifications.pushEnabled": {
    category: "Notifications",
    defaultValue: true,
    schema: z.boolean(),
  },
  "notifications.reminderHour": {
    category: "Notifications",
    defaultValue: 9,
    schema: z.number().int().min(0).max(23),
  },
  "reporting.workdayHours": {
    category: "Reporting",
    defaultValue: 8,
    schema: z.number().positive().max(24),
  },
  "reporting.requireDailyReport": {
    category: "Reporting",
    defaultValue: true,
    schema: z.boolean(),
  },
  "reporting.reviewSlaHours": {
    category: "Reporting",
    defaultValue: 48,
    schema: z.number().int().positive(),
  },
  "system.itemsPerPage": {
    category: "System",
    defaultValue: 20,
    schema: z.number().int().min(5).max(200),
  },
  "system.dateFormat": {
    category: "System",
    defaultValue: "yyyy-mm-dd",
    schema: z.enum(["yyyy-mm-dd", "dd/mm/yyyy", "mm/dd/yyyy"]),
  },
  "workload.gradeWeights": {
    category: "Workload",
    defaultValue: DEFAULT_DIFFICULTY_WEIGHTS,
    schema: z.object({
      A: z.number().min(0).max(100),
      B: z.number().min(0).max(100),
      C: z.number().min(0).max(100),
      D: z.number().min(0).max(100),
      E: z.number().min(0).max(100),
    }),
  },
  "workload.gradeLabels": {
    category: "Workload",
    defaultValue: DEFAULT_DIFFICULTY_LABELS,
    schema: z.object({
      A: z.string().min(1).max(50),
      B: z.string().min(1).max(50),
      C: z.string().min(1).max(50),
      D: z.string().min(1).max(50),
      E: z.string().min(1).max(50),
    }),
  },
  "workload.thresholds": {
    category: "Workload",
    defaultValue: DEFAULT_WORKLOAD_THRESHOLDS,
    schema: z.object({
      normalMax: z.number().min(1).max(200),
      highMax: z.number().min(1).max(500),
    }),
  },
};

@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async getAll() {
    const stored = await this.prisma.systemSetting.findMany();
    const storedByKey = new Map(stored.map((row) => [row.key, row.value]));

    return {
      settings: Object.entries(SETTING_DEFINITIONS).map(
        ([key, definition]) => ({
          key,
          category: definition.category,
          value: storedByKey.has(key)
            ? storedByKey.get(key)
            : definition.defaultValue,
        }),
      ),
    };
  }

  async update(values: Record<string, unknown>, actorId: string) {
    for (const [key, value] of Object.entries(values)) {
      const definition = SETTING_DEFINITIONS[key];
      if (!definition) {
        throw new BadRequestException(`Unknown setting: ${key}`);
      }
      const parsed = definition.schema.safeParse(value);
      if (!parsed.success) {
        throw new BadRequestException(
          `Invalid value for ${key}: ${parsed.error.issues[0]?.message ?? "invalid"}`,
        );
      }

      await this.prisma.systemSetting.upsert({
        where: { key },
        create: {
          key,
          value: parsed.data as any,
          category: definition.category,
          updatedById: actorId,
        },
        update: {
          value: parsed.data as any,
          category: definition.category,
          updatedById: actorId,
        },
      });
    }

    return this.getAll();
  }
}
