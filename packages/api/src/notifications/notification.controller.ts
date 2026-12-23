import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  MessageEvent,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Sse,
  UseGuards,
} from "@nestjs/common";
import { Request } from "express";
import { from, interval, map, merge, Observable } from "rxjs";
import { SkipThrottle } from "@nestjs/throttler";
import { AuthGuard } from "../auth/guards/auth.guard";
import { Auth } from "../common/decorators/auth.decorator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { Role } from "@erp/shared";
import { NotificationService } from "./notification.service";
import { NotificationEventsService } from "./notification-events.service";
import { PushService } from "./push.service";
import { NotificationSchedulerService } from "./notification-scheduler.service";
import { z } from "zod";
import { isPublicHttpsUrl } from "./push-url";

const subscribeSchema = z.object({
  // The server POSTs to this address, so it must not reach internal hosts
  endpoint: z.string().url().refine(isPublicHttpsUrl, "Invalid push endpoint"),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

const unsubscribeSchema = z.object({
  endpoint: z.string().min(1),
});

function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new BadRequestException(
      result.error.issues[0]?.message ?? "Invalid request body",
    );
  }
  return result.data;
}

@Controller("notifications")
export class NotificationController {
  constructor(
    private readonly notificationService: NotificationService,
    private readonly events: NotificationEventsService,
    private readonly pushService: PushService,
    private readonly scheduler: NotificationSchedulerService,
  ) {}

  @Get()
  @UseGuards(AuthGuard)
  async list(@CurrentUser() user: any, @Query() query: any) {
    return this.notificationService.getNotifications(user.id, {
      page: Number(query.page) || 1,
      limit: Number(query.limit) || 20,
      category: query.category || undefined,
    });
  }

  @Get("unread-count")
  @UseGuards(AuthGuard)
  async unreadCount(@CurrentUser() user: any) {
    return this.notificationService.getUnreadCount(user.id);
  }

  @Sse("stream")
  @SkipThrottle()
  @UseGuards(AuthGuard)
  stream(@CurrentUser() user: any): Observable<MessageEvent> {
    const initialUnread$ = from(
      this.notificationService.getUnreadCount(user.id),
    ).pipe(
      map((result) => ({
        type: "unread",
        data: { count: result.count },
      })),
    );

    // Keeps proxies and browsers from closing an idle stream.
    const heartbeat$ = interval(25000).pipe(
      map(() => ({ type: "ping", data: {} })),
    );

    return merge(initialUnread$, this.events.subscribe(user.id), heartbeat$);
  }

  @Patch("read-all")
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard)
  async markAllAsRead(@CurrentUser() user: any) {
    return this.notificationService.markAllAsRead(user.id);
  }

  @Patch(":id/read")
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard)
  async markAsRead(@CurrentUser() user: any, @Param("id") id: string) {
    return this.notificationService.markAsRead(id, user.id);
  }

  @Get("push/public-key")
  @UseGuards(AuthGuard)
  async pushPublicKey() {
    return { publicKey: this.pushService.getPublicKey() };
  }

  @Post("push/subscribe")
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(AuthGuard)
  async subscribePush(
    @CurrentUser() user: any,
    @Body() body: unknown,
    @Req() request: Request,
  ) {
    const dto = parseBody(subscribeSchema, body);
    const subscription = await this.pushService.subscribe(
      user.id,
      dto,
      request.headers["user-agent"],
    );
    return { id: subscription.id, endpoint: subscription.endpoint };
  }

  @Delete("push/subscribe")
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard)
  async unsubscribePush(@CurrentUser() user: any, @Body() body: unknown) {
    const { endpoint } = parseBody(unsubscribeSchema, body);
    return this.pushService.unsubscribe(user.id, endpoint);
  }

  @Post("deadline-check")
  @HttpCode(HttpStatus.OK)
  @Auth(Role.ADMIN)
  async deadlineCheck() {
    return this.scheduler.checkApproachingDeadlines();
  }
}
