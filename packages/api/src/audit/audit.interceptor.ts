import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from "@nestjs/common";
import { from, Observable } from "rxjs";
import { map, mergeMap } from "rxjs/operators";
import { AuditService, sanitizeAuditPayload } from "./audit.service";

const MUTATING_METHODS = new Set(["POST", "PATCH", "PUT", "DELETE"]);

const ENTITY_NAMES: Record<string, string> = {
  auth: "Auth",
  users: "User",
  profile: "User",
  projects: "Project",
  tasks: "Task",
  subtasks: "Subtask",
  workload: "Workload",
  "daily-reports": "DailyReport",
  notifications: "Notification",
  calendar: "Calendar",
  reports: "Report",
  audit: "AuditLog",
  announcements: "Announcement",
  settings: "SystemSetting",
};

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly auditService: AuditService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const method = String(request.method ?? "").toUpperCase();

    if (!MUTATING_METHODS.has(method)) {
      return next.handle();
    }

    return next.handle().pipe(
      mergeMap((data) =>
        from(this.write(request, data)).pipe(map(() => data)),
      ),
    );
  }

  private async write(request: any, response: any): Promise<void> {
    try {
      const actorId =
        request.user?.id ??
        response?.user?.id ??
        response?.data?.user?.id;
      if (!actorId) return;

      // Nest registers full paths ("/api/v1/users/:id"); req.baseUrl is empty
      const path: string = `${request.baseUrl ?? ""}${request.route?.path ?? ""}`.replace(/\/$/, "");
      const segment =
        path.split("/").find((part) => part && part !== "api" && !/^v\d+$/.test(part)) ?? "";

      await this.auditService.record({
        actorId,
        action: `${request.method} ${path}`.trim(),
        entityType: ENTITY_NAMES[segment] ?? "System",
        entityId:
          request.params?.id ??
          response?.id ??
          response?.data?.id ??
          undefined,
        after: sanitizeAuditPayload(request.body ?? {}),
        ipAddress: request.ip,
        userAgent: request.headers?.["user-agent"],
      });
    } catch {
      // Auditing is best-effort and must never fail the request.
    }
  }
}
