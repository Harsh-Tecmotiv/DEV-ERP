/* Verify the SMTP login without sending an email. Temporary diagnostic. */
const fs = require("fs");
const path = require("path");
const nodemailer = require("nodemailer");

const env = {};
const raw = fs.readFileSync(path.join(__dirname, "..", ".env"), "utf8");
for (const line of raw.split(/\r?\n/)) {
  const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (!match) continue;
  env[match[1]] = match[2].replace(/^"|"$/g, "");
}

const transporter = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: Number(env.SMTP_PORT) || 587,
  secure: false,
  auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
});

transporter
  .verify()
  .then(async () => {
    console.log("SMTP OK: login accepted");
    if (process.argv.includes("--send")) {
      await transporter.sendMail({
        from: env.SMTP_FROM,
        to: env.SMTP_USER,
        subject: "ERP Personnel SMTP test",
        text: "If you can read this, outgoing email from ERP Personnel works.",
      });
      console.log("Test email sent to", env.SMTP_USER);
    }
    process.exit(0);
  })
  .catch((error) => {
    console.error("SMTP FAILED:", error.message);
    process.exit(1);
  });
