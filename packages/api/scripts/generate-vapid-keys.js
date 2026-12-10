// Generates VAPID keys for browser push and appends them to the local .env.
// .env is git-ignored; never commit the private key.
const webpush = require("web-push");
const fs = require("fs");
const path = require("path");

const envPath = path.join(__dirname, "..", "..", "..", ".env");
const existing = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf8") : "";

if (existing.includes("VAPID_PUBLIC_KEY")) {
  console.log("VAPID keys already present in .env");
  process.exit(0);
}

const keys = webpush.generateVAPIDKeys();
const block = [
  "",
  "# Browser push (generated locally; never commit)",
  `VAPID_PUBLIC_KEY="${keys.publicKey}"`,
  `VAPID_PRIVATE_KEY="${keys.privateKey}"`,
  'VAPID_SUBJECT="mailto:admin@erp-personnel.local"',
  "",
].join("\n");

fs.appendFileSync(envPath, block);
console.log("VAPID keys written to .env");
