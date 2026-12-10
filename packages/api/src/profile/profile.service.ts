import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";

export interface UpdateProfileInput {
  avatarUrl?: string | null;
  notificationPreferences?: {
    email?: boolean;
    inApp?: boolean;
    push?: boolean;
  };
}

@Injectable()
export class ProfileService {
  constructor(private readonly prisma: PrismaService) {}

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        role: true,
        isActive: true,
        avatarUrl: true,
        notificationPreferences: true,
        createdAt: true,
        lastLoginAt: true,
        employeeProfile: {
          select: {
            employeeId: true,
            department: true,
            hireDate: true,
            subAdmin: { select: { id: true, email: true } },
            reportingManager: { select: { id: true, email: true } },
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException("User not found");
    }
    return user;
  }

  async updateProfile(userId: string, data: UpdateProfileInput) {
    return this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(data.avatarUrl !== undefined && { avatarUrl: data.avatarUrl }),
        ...(data.notificationPreferences !== undefined && {
          notificationPreferences: data.notificationPreferences as any,
        }),
      },
      select: {
        id: true,
        email: true,
        role: true,
        avatarUrl: true,
        notificationPreferences: true,
        updatedAt: true,
      },
    });
  }
}
