import { reschedule } from "./reschedule";

describe("reschedule", () => {
  const user = { id: "admin-1" };
  const data = { dueDate: "2026-12-10" };
  const setup = (subtask: object | null) => {
    const deps = {
      prisma: { subtask: { findUnique: jest.fn().mockResolvedValue(subtask) } } as any,
      tasks: { update: jest.fn() },
      subtasks: { update: jest.fn() },
    };
    return deps;
  };

  it("sends a subtask through the subtask rules", async () => {
    const deps = setup({ id: "s1" });
    await reschedule(deps, "s1", data, user);
    expect(deps.subtasks.update).toHaveBeenCalledWith("s1", data, user);
    expect(deps.tasks.update).not.toHaveBeenCalled();
  });

  it("sends a task through the task rules", async () => {
    const deps = setup(null);
    await reschedule(deps, "t1", data, user);
    expect(deps.tasks.update).toHaveBeenCalledWith("t1", data, user);
  });
});
