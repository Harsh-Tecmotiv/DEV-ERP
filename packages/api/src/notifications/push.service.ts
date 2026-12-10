import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
} from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import * as webpush from "web-push";

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  category?: string;
}

export interface PushSubscriptionDto {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

const RETRY_DELAY_MS = 250;

@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  private configured = false;

  constructor(private readonly prisma: PrismaService) {
    const publicKey = process.env.VAPID_PUBLIC_KEY;
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    const subject =
      process.env.VAPID_SUBJECT ?? "mailto:admin@erp-personnel.local";

    if (publicKey && privateKey) {
      webpush.setVapidDetails(subject, publicKey, privateKey);
      this.configured = true;
    } else {
      this.logger.warn(
        "VAPID keys not configured - browser push is disabled (in-app notifications still work)",
      );
    }
  }

  getPublicKey(): string | null {
    return process.env.VAPID_PUBLIC_KEY ?? null;
  }

  async subscribe(
    userId: string,
    dto: PushSubscriptionDto,
    userAgent?: string,
  ) {
    if (!dto?.endpoint || !dto?.keys?.p256dh || !dto?.keys?.auth) {
      throw new BadRequestException("Invalid push subscription");
    }

    // A browser endpoint identifies one device. Never let a different user
    // take over an existing subscription.
    const existing = await this.prisma.pushSubscription.findUnique({
      where: { endpoint: dto.endpoint },
    });
    if (existing && existing.userId !== userId) {
      throw new ConflictException(
        "This browser subscription belongs to another account",
      );
    }

    // Re-subscribing from the same user updates the keys in place.
    return this.prisma.pushSubscription.upsert({
      where: { endpoint: dto.endpoint },
      update: {
        userId,
        p256dh: dto.keys.p256dh,
        auth: dto.keys.auth,
        userAgent: userAgent ?? null,
      },
      create: {
        userId,
        endpoint: dto.endpoint,
        p256dh: dto.keys.p256dh,
        auth: dto.keys.auth,
        userAgent: userAgent ?? null,
      },
    });
  }

  async unsubscribe(
    userId: string,
    endpoint: string,
  ): Promise<{ removed: boolean }> {
    const result = await this.prisma.pushSubscription.deleteMany({
      where: { userId, endpoint },
    });
    return { removed: result.count > 0 };
  }

  async sendToUser(
    userId: string,
    payload: PushPayload,
  ): Promise<{ sent: number; removed: number }> {
    if (!this.configured) {
      return { sent: 0, removed: 0 };
    }

    const subscriptions = await this.prisma.pushSubscription.findMany({
      where: { userId },
    });

    let sent = 0;
    let removed = 0;

    for (const sub of subscriptions) {
      const target = {
        endpoint: sub.endpoint,
        keys: { p256dh: sub.p256dh, auth: sub.auth },
      };

      // One retry for transient push-service failures.
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          await webpush.sendNotification(target, JSON.stringify(payload));
          sent++;
          break;
        } catch (err: any) {
          const status = err?.statusCode;

          if (status === 404 || status === 410) {
            // Subscription is gone (uninstalled/expired): clean it up.
            await this.prisma.pushSubscription.deleteMany({
              where: { endpoint: sub.endpoint },
            });
            removed++;
            break;
          }

          if ((status === 429 || status >= 500) && attempt === 0) {
            await new Promise((resolve) =>
              setTimeout(resolve, RETRY_DELAY_MS),
            );
            continue;
          }

          this.logger.warn(
            `Push delivery failed for ${sub.endpoint}: ${status ?? err?.message}`,
          );
          break;
        }
      }
    }

    return { sent, removed };
  }
}
