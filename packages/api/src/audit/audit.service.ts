import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";

const SENSITIVE_KEYS = new Set([
  "password",
  "currentpassword",
  "newpassword",
  "token",
  "refreshtoken",
  "accesstoken",
  "secret",
  "p256dh",
  "auth",
]);

/** Remove credentials before anything reaches the audit trail. */
export function sanitizeAuditPayload(value: unknown): any {
  if (Array.isArray(value)) return value.map(sanitizeAuditPayload);
  if (value && typeof value === "object") {
    const output: Record<string, any> = {};
    for (const [key, nested] of Object.entries(value)) {
      if (SENSITIVE_KEYS.has(key.toLowerCase())) continue;
      output[key] = sanitizeAuditPayload(nested);
    }
    return output;
  }
  return value;
}

export interface AuditInput {
  actorId?: string;
  action: string;
  entityType: string;
  entityId?: string;
  before?: unknown;
  after?: unknown;
  metadata?: unknown;
  ipAddress?: string;
  userAgent?: string;
}

export interface AuditQuery {
  actorId?: string;
  entityType?: string;
  action?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
}

/** A bare date means "up to the end of that day", not its first midnight. */
function endBound(value: string) {
  const end = new Date(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return { lte: end };
  end.setUTCDate(end.getUTCDate() + 1);
  return { lt: end };
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Append-only. A failed audit write never fails the business request. */
  async record(input: AuditInput): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          actorId: input.actorId ?? null,
          action: input.action,
          entityType: input.entityType,
          entityId: input.entityId ?? null,
          before: input.before === undefined ? undefined : (input.before as any),
          after: input.after === undefined ? undefined : (input.after as any),
          metadata:
            input.metadata === undefined ? undefined : (input.metadata as any),
          ipAddress: input.ipAddress ?? null,
          userAgent: input.userAgent ?? null,
        },
      });
    } catch (err: any) {
      this.logger.warn(`Audit write failed: ${err?.message ?? err}`);
    }
  }

  async findAll(query: AuditQuery = {}) {
    const page = query.page && query.page > 0 ? query.page : 1;
    const limit = Math.min(query.limit && query.limit > 0 ? query.limit : 50, 200);

    const where: any = {};
    if (query.actorId) where.actorId = query.actorId;
    if (query.entityType) where.entityType = query.entityType;
    if (query.action) {
      where.action = { contains: query.action, mode: "insensitive" };
    }
    if (query.startDate || query.endDate) {
      where.createdAt = {
        ...(query.startDate && { gte: new Date(query.startDate) }),
        ...(query.endDate && endBound(query.endDate)),
      };
    }

    const [auditLogs, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        include: {
          actor: { select: { id: true, email: true, role: true } },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return { auditLogs, total, page, limit };
  }
}
