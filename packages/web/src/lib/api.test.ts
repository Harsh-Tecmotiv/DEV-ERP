// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { authApi, SESSION_EXPIRED_EVENT, tasksApi } from "./api";

const unauthorized = () =>
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) }),
  );

describe("session expiry", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("announces a 401 from a normal request, but not from a login attempt", async () => {
    unauthorized();
    const listener = vi.fn();
    window.addEventListener(SESSION_EXPIRED_EVENT, listener);

    await expect(authApi.login("a@b.test", "x")).rejects.toThrow();
    expect(listener).not.toHaveBeenCalled();

    await expect(tasksApi.get("t1")).rejects.toThrow();
    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener(SESSION_EXPIRED_EVENT, listener);
  });
});
