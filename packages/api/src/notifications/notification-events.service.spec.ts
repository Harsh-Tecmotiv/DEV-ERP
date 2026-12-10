import { firstValueFrom, take } from "rxjs";
import { NotificationEventsService } from "./notification-events.service";

describe("NotificationEventsService", () => {
  let service: NotificationEventsService;

  beforeEach(() => {
    service = new NotificationEventsService();
  });

  it("delivers an event to subscribers of the same user", async () => {
    const received = firstValueFrom(service.subscribe("user-1").pipe(take(1)));

    service.publish("user-1", { type: "notification", data: { id: "n1" } });

    await expect(received).resolves.toEqual({
      type: "notification",
      data: { id: "n1" },
    });
  });

  it("does not deliver another user's events", () => {
    const next = jest.fn();
    const subscription = service.subscribe("user-1").subscribe(next);

    service.publish("user-2", { type: "notification", data: { id: "n2" } });

    expect(next).not.toHaveBeenCalled();
    subscription.unsubscribe();
  });

  it("publishes unread-count updates", () => {
    const next = jest.fn();
    const subscription = service.subscribe("user-1").subscribe(next);

    service.publishUnread("user-1", 4);

    expect(next).toHaveBeenCalledWith({ type: "unread", data: { count: 4 } });
    subscription.unsubscribe();
  });
});
