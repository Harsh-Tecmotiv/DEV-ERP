import { Logger } from "@nestjs/common";
import { EmailService } from "./email.service";

describe("EmailService without a transport", () => {
  const env = { ...process.env };
  afterEach(() => {
    process.env = { ...env };
    jest.restoreAllMocks();
  });

  it("never logs the message body in production", async () => {
    delete process.env.RESEND_API_KEY;
    delete process.env.BREVO_API_KEY;
    delete process.env.SMTP_HOST;
    process.env.NODE_ENV = "production";
    const log = jest.spyOn(Logger.prototype, "log").mockImplementation(() => {});
    jest.spyOn(Logger.prototype, "warn").mockImplementation(() => {});

    await expect(
      new EmailService().sendNotification("a@x.com", "s", "secret-token"),
    ).rejects.toThrow("No email transport");
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret-token");
  });
});
