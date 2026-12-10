import { Test } from "@nestjs/testing";
import { TaskAttachmentService } from "./task-attachment.service";
import { PrismaService } from "../prisma/prisma.service";
import { mockPrismaService } from "../__mocks__/prisma.mock";
import { Role } from "@erp/shared";

describe("TaskAttachmentService", () => {
  let service: TaskAttachmentService;
  let prisma: typeof mockPrismaService;

  const admin = { id: "admin-1", email: "admin@erp.test", role: Role.ADMIN, isActive: true };
  const employee = { id: "emp-1", email: "emp@erp.test", role: Role.EMPLOYEE, isActive: true };

  const attachment = {
    id: "attachment-1",
    fileName: "design.pdf",
    filePath: "/uploads/task-1/design.pdf",
    fileSize: 1024,
    mimeType: "application/pdf",
    taskId: "task-1",
    uploadedById: "emp-1",
    uploadedAt: new Date(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new TaskAttachmentService(
      mockPrismaService as unknown as PrismaService,
    );
    prisma = mockPrismaService;
  });

  describe("uploadAttachment", () => {
    it("should record attachment metadata", async () => {
      prisma.task.findUnique.mockResolvedValue({ id: "task-1", assigneeId: "emp-1" });
      prisma.taskAttachment.create.mockResolvedValue(attachment);
      prisma.taskActivity.create.mockResolvedValue({});

      const result = await service.uploadAttachment(
        "task-1",
        {
          fileName: "design.pdf",
          filePath: "/uploads/task-1/design.pdf",
          fileSize: 1024,
          mimeType: "application/pdf",
        },
        employee,
      );

      expect(prisma.taskAttachment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            fileName: "design.pdf",
            filePath: "/uploads/task-1/design.pdf",
            fileSize: 1024,
            mimeType: "application/pdf",
            taskId: "task-1",
            uploadedById: "emp-1",
          }),
        }),
      );
      expect(result.fileName).toBe("design.pdf");
    });

    it("should reject attachment on non-existent task", async () => {
      prisma.task.findUnique.mockResolvedValue(null);

      await expect(
        service.uploadAttachment(
          "task-99",
          { fileName: "x.pdf", filePath: "/x.pdf", fileSize: 1 },
          employee,
        ),
      ).rejects.toThrow("not found");
    });
  });

  describe("listAttachments", () => {
    it("should return attachments for a task", async () => {
      prisma.taskAttachment.findMany.mockResolvedValue([attachment]);
      prisma.taskAttachment.count.mockResolvedValue(1);

      const result = await service.listAttachments("task-1");

      expect(result.attachments.length).toBe(1);
      expect(result.attachments[0].fileName).toBe("design.pdf");
    });
  });

  describe("deleteAttachment", () => {
    it("should allow uploader to delete their attachment", async () => {
      prisma.taskAttachment.findUnique.mockResolvedValue({
        ...attachment,
        uploadedById: "emp-1",
      });
      prisma.taskAttachment.delete.mockResolvedValue({});

      await service.deleteAttachment("attachment-1", employee);

      expect(prisma.taskAttachment.delete).toHaveBeenCalledWith({
        where: { id: "attachment-1" },
      });
    });

    it("should not allow non-uploader to delete", async () => {
      const otherUser = { id: "emp-2", email: "emp2@erp.test", role: Role.EMPLOYEE, isActive: true };
      prisma.taskAttachment.findUnique.mockResolvedValue({
        ...attachment,
        uploadedById: "emp-1",
      });

      await expect(
        service.deleteAttachment("attachment-1", otherUser),
      ).rejects.toThrow("cannot delete this attachment");
    });
  });
});
