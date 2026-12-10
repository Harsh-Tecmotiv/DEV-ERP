import { Test } from "@nestjs/testing";
import { TaskCommentService } from "./task-comment.service";
import { PrismaService } from "../prisma/prisma.service";
import { NotificationService } from "../notifications/notification.service";
import { mockPrismaService } from "../__mocks__/prisma.mock";
import { Role } from "@erp/shared";

describe("TaskCommentService", () => {
  let service: TaskCommentService;
  let prisma: typeof mockPrismaService;
  let notificationService: NotificationService;

  const admin = { id: "admin-1", email: "admin@erp.test", role: Role.ADMIN, isActive: true };
  const employee = { id: "emp-1", email: "emp@erp.test", role: Role.EMPLOYEE, isActive: true };

  const comment = {
    id: "comment-1",
    content: "Looking into this",
    taskId: "task-1",
    authorId: "emp-1",
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    notificationService = {
      notifyUsers: jest.fn().mockResolvedValue(0),
    } as unknown as NotificationService;
    service = new TaskCommentService(
      mockPrismaService as unknown as PrismaService,
      notificationService,
    );
    prisma = mockPrismaService;
  });

  describe("createComment", () => {
    it("should create a comment on a task", async () => {
      prisma.task.findUnique.mockResolvedValue({ id: "task-1", assigneeId: "emp-1" });
      prisma.taskComment.create.mockResolvedValue(comment);
      prisma.taskActivity.create.mockResolvedValue({});

      const result = await service.createComment(
        "task-1",
        { content: "Looking into this" },
        employee,
      );

      expect(prisma.taskComment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            content: "Looking into this",
            taskId: "task-1",
            authorId: "emp-1",
          }),
        }),
      );
      expect(result.content).toBe("Looking into this");
    });

    it("should reject empty comment", async () => {
      await expect(
        service.createComment("task-1", { content: "" }, employee),
      ).rejects.toThrow("content is required");
    });

    it("notifies the assignee and creator but not the comment author", async () => {
      prisma.task.findUnique.mockResolvedValue({
        id: "task-1",
        title: "Fix login",
        assigneeId: "emp-2",
        createdById: "sub-1",
      });
      prisma.taskComment.create.mockResolvedValue(comment);
      prisma.taskActivity.create.mockResolvedValue({});

      await service.createComment(
        "task-1",
        { content: "Looking into this" },
        admin,
      );

      expect(notificationService.notifyUsers).toHaveBeenCalledWith(
        ["emp-2", "sub-1"],
        expect.objectContaining({
          type: "TASK_COMMENT",
          link: "/tasks/task-1",
        }),
      );
    });

    it("should reject comment on non-existent task", async () => {
      prisma.task.findUnique.mockResolvedValue(null);

      await expect(
        service.createComment("task-99", { content: "Hello" }, employee),
      ).rejects.toThrow("not found");
    });
  });

  describe("getComments", () => {
    it("should return comments for a task", async () => {
      prisma.taskComment.findMany.mockResolvedValue([comment]);
      prisma.taskComment.count.mockResolvedValue(1);

      const result = await service.getComments("task-1", { page: 1, limit: 20 });

      expect(prisma.taskComment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { taskId: "task-1" },
          orderBy: { createdAt: "asc" },
        }),
      );
      expect(result.comments.length).toBe(1);
    });
  });

  describe("deleteComment", () => {
    it("should allow author to delete their comment", async () => {
      prisma.taskComment.findUnique.mockResolvedValue({
        ...comment,
        authorId: "emp-1",
      });
      prisma.taskComment.delete.mockResolvedValue({});

      await service.deleteComment("comment-1", employee);

      expect(prisma.taskComment.delete).toHaveBeenCalledWith({
        where: { id: "comment-1" },
      });
    });

    it("should not allow non-author to delete comment", async () => {
      const otherUser = { id: "emp-2", email: "emp2@erp.test", role: Role.EMPLOYEE, isActive: true };
      prisma.taskComment.findUnique.mockResolvedValue({
        ...comment,
        authorId: "emp-1",
      });

      await expect(
        service.deleteComment("comment-1", otherUser),
      ).rejects.toThrow("cannot delete this comment");
    });
  });
});
