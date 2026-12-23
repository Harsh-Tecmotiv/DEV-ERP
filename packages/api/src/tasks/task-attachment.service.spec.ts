import { PrismaService } from "../prisma/prisma.service";
import { mockPrismaService } from "../__mocks__/prisma.mock";
import { MAX_ATTACHMENT_BYTES, Role } from "@erp/shared";
import { TaskAttachmentService } from "./task-attachment.service";
import { downloadHeader } from "./download-header";

describe("TaskAttachmentService", () => {
  let service: TaskAttachmentService;
  const prisma = mockPrismaService;

  const employee = { id: "emp-1", email: "emp@erp.test", role: Role.EMPLOYEE, isActive: true };
  const outsider = { id: "emp-2", email: "emp2@erp.test", role: Role.EMPLOYEE, isActive: true };
  const task = { id: "task-1", assigneeId: "emp-1", createdById: "admin-1" };
  const file = {
    originalname: "design.pdf",
    mimetype: "application/pdf",
    size: 4,
    buffer: Buffer.from("data"),
  };

  beforeEach(() => {
    jest.resetAllMocks();
    service = new TaskAttachmentService(prisma as unknown as PrismaService);
    prisma.task.findUnique.mockResolvedValue(task);
    prisma.taskAttachment.count.mockResolvedValue(0);
    prisma.taskAttachment.create.mockResolvedValue({ id: "a1", fileName: "design.pdf" });
  });

  it("stores the file and never selects it back", async () => {
    await service.uploadAttachment("task-1", file, employee);

    const call = prisma.taskAttachment.create.mock.calls[0][0];
    expect(call.data).toMatchObject({ fileName: "design.pdf", data: file.buffer, fileSize: 4 });
    expect(call.select.data).toBeUndefined();
  });

  it("rejects empty and oversized files", async () => {
    await expect(service.uploadAttachment("task-1", undefined, employee)).rejects.toThrow("not empty");
    await expect(
      service.uploadAttachment("task-1", { ...file, size: MAX_ATTACHMENT_BYTES + 1 }, employee),
    ).rejects.toThrow("at most 5 MB");
    expect(prisma.taskAttachment.create).not.toHaveBeenCalled();
  });

  it("refuses upload and download to someone without access to the task", async () => {
    prisma.taskAttachment.findUnique.mockResolvedValue({
      taskId: "task-1",
      fileName: "design.pdf",
      data: file.buffer,
    });

    await expect(service.uploadAttachment("task-1", file, outsider)).rejects.toThrow("cannot access");
    await expect(service.getFile("a1", outsider)).rejects.toThrow("cannot access");
    await expect(service.getFile("a1", employee)).resolves.toMatchObject({ fileName: "design.pdf" });
  });

  it("lets only the uploader or an Admin delete", async () => {
    prisma.taskAttachment.findUnique.mockResolvedValue({ taskId: "task-1", uploadedById: "admin-1" });

    await expect(service.deleteAttachment("a1", employee)).rejects.toThrow("cannot delete");
    expect(prisma.taskAttachment.delete).not.toHaveBeenCalled();
  });
});

describe("downloadHeader", () => {
  it("keeps the header ASCII and cannot be broken out of", () => {
    expect(downloadHeader('é "a"\r\n(1).txt')).toBe(
      "attachment; filename=\"_ _a___(1).txt\"; filename*=UTF-8''%C3%A9%20%22a%22%0D%0A%281%29.txt",
    );
  });
});
