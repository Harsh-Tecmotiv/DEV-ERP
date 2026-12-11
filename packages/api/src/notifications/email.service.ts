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
    } else {
      // Development fallback: log emails to console
      this.logger.warn("SMTP not configured — emails will be logged to console");
    }
  }

  async sendNotification(to: string, subject: string, text: string): Promise<void> {
    if (this.transporter) {
      await this.transporter.sendMail({
        from: process.env.SMTP_FROM ?? "noreply@erp-personnel.internal",
        to,
        subject,
        text,
      });
      return;
    }

    // Development fallback: log to console
    this.logger.log(`\n--- EMAIL NOTIFICATION ---\nTo: ${to}\nSubject: ${subject}\n${text}\n---`);
  }
}
