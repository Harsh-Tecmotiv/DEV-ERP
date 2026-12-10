import { registerAs } from "@nestjs/config";

export const configuration = registerAs("app", () => ({
  port: Number(process.env.PORT) || 4000,
  nodeEnv: process.env.NODE_ENV ?? "development",
  appUrl: process.env.APP_URL ?? "http://localhost:5173",
  apiUrl: process.env.API_URL ?? "http://localhost:4000",
  corsOrigin: process.env.CORS_ORIGIN ?? "http://localhost:5173",
  session: {
    secret: process.env.SESSION_SECRET ?? "dev-secret-change-me",
    maxAge: Number(process.env.SESSION_MAX_AGE) || 86400000,
  },
  bcrypt: {
    saltRounds: Number(process.env.BCRYPT_SALT_ROUNDS) || 12,
  },
  passwordReset: {
    expiryMinutes: Number(process.env.PASSWORD_RESET_TOKEN_EXPIRY_MINUTES) || 15,
  },
  smtp: {
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
    from: process.env.SMTP_FROM ?? "noreply@erp-personnel.internal",
  },
  push: {
    publicKey: process.env.VAPID_PUBLIC_KEY,
    privateKey: process.env.VAPID_PRIVATE_KEY,
    subject: process.env.VAPID_SUBJECT ?? "mailto:admin@erp-personnel.local",
  },
}));

export function validateConfig(config: Record<string, unknown>) {
  const errors: string[] = [];

  if (!config.DATABASE_URL) {
    errors.push("DATABASE_URL is required");
  }

  if (
    (config as any).app?.session?.secret === "dev-secret-change-me" &&
    (config as any).app?.nodeEnv === "production"
  ) {
    errors.push("SESSION_SECRET must be set in production");
  }

  if (errors.length > 0) {
    throw new Error(`Configuration validation failed: ${errors.join(", ")}`);
  }

  return config;
}
