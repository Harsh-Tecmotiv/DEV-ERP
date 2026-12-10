import { Controller, Get, Query } from "@nestjs/common";
import { Role } from "@erp/shared";
import { Auth } from "../common/decorators/auth.decorator";
import { AuditService } from "./audit.service";

/**
 * Read-only by design: audit records are append-only. There is deliberately
 * no update or delete route.
 */
@Controller("audit-logs")
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @Auth(Role.ADMIN)
  async list(@Query() query: any) {
    return this.auditService.findAll({
      actorId: query.actorId,
      entityType: query.entityType,
      action: query.action,
      startDate: query.startDate,
      endDate: query.endDate,
      page: query.page ? Number(query.page) : undefined,
      limit: query.limit ? Number(query.limit) : undefined,
    });
  }
}
