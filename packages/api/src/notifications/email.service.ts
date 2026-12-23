import { Injectable, Logger } from "@nestjs/common";
import * as nodemailer from "nodemailer";

interface SendNotificationInput {
  to: string;
  subject: string;
  text: string;
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private transporter: nodemailer.Transporter | null = null;

  constructor() {
    this.initializeTransporter();
  }

  private initializeTransporter() {
    if (process.env.RESEND_API_KEY) {
      this.logger.log("Resend HTTPS email transport configured");
    } else if (process.env.BREVO_API_KEY) {
      this.logger.log("Brevo HTTPS email transport configured");
    }

    const host = process.env.SMTP_HOST;
    const port = Number(process.env.SMTP_PORT) || 587;
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;

    if (host && user && pass) {
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
      });
      this.logger.log("SMTP email transport configured");
    } else if (!process.env.RESEND_API_KEY && !process.env.BREVO_API_KEY) {
      // Development fallback: log emails to console
      this.logger.warn("No email transport configured — emails are logged in development and fail in production");
    }
  }

  async sendNotification(to: string, subject: string, text: string, html?: string): Promise<void> {
    const from = process.env.SMTP_FROM ?? "noreply@erp-personnel.internal";

    if (process.env.RESEND_API_KEY) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ from, to: [to], subject, text, ...(html ? { html } : {}) }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        const errBody = await res.text();
        throw new Error(`Resend API error (${res.status}): ${errBody}`);
      }
      return;
    }

    if (process.env.BREVO_API_KEY) {
      const match = from.match(/^\s*(?:"?([^"<]+)"?\s*)?<([^>]+)>\s*$/);
      const sender = match
        ? { ...(match[1]?.trim() ? { name: match[1].trim() } : {}), email: match[2].trim() }
        : { email: from.trim() };
      const res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": process.env.BREVO_API_KEY,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sender,
          to: [{ email: to }],
          subject,
          textContent: text,
          ...(html ? { htmlContent: html } : {}),
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        const errBody = await res.text();
        throw new Error(`Brevo API error (${res.status}): ${errBody}`);
      }
      return;
    }

    if (this.transporter) {
      await this.transporter.sendMail({
        from,
        to,
        subject,
        text,
        ...(html ? { html } : {}),
      });
      return;
    }

    // Bodies carry passwords and reset links: never log them in production
    if (process.env.NODE_ENV === "production") {
      throw new Error("No email transport configured");
    }

    this.logger.log(`\n--- EMAIL NOTIFICATION ---\nTo: ${to}\nSubject: ${subject}\n${text}\n---`);
  }
}
