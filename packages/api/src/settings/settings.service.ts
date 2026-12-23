import { BadRequestException, Injectable } from "@nestjs/common";
import { z } from "zod";
import { PrismaService } from "../prisma/prisma.service";
import { DEFAULT_DIFFICULTY_LABELS, DEFAULT_DIFFICULTY_WEIGHTS, DEFAULT_WORKLOAD_THRESHOLDS, DEFAULT_TIME_ZONE, todayIn } from "@erp/shared";

interface SettingDefinition {
  category: string;
  defaultValue: unknown;
  schema: z.ZodTypeAny;
}

export const SETTING_DEFINITIONS: Record<string, SettingDefinition> = {
  "organization.timezone": {
    category: "Organization",
    defaultValue: DEFAULT_TIME_ZONE,
    schema: z.string().refine((value) => {
      try {
        todayIn(value);
        return true;
      } catch {
        return false;
      }
    }, "Unknown time zone, use a name such as Asia/Kolkata"),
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
