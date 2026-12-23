import { isPublicHttpsUrl } from "./push-url";

describe("isPublicHttpsUrl", () => {
  it("accepts push services and rejects internal targets", () => {
    expect(isPublicHttpsUrl("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    for (const url of [
      "http://fcm.googleapis.com/x",
      "https://10.0.0.5/x",
      "https://localhost/x",
      "https://[::1]/x",
      "https://db.internal/x",
      "https://2130706433/x",
    ]) {
      expect(isPublicHttpsUrl(url)).toBe(false);
    }
  });
});
