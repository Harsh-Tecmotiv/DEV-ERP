#!/usr/bin/env node
/*
 * Create the first Admin account.
 *
 * Usage:
 *   node scripts/create-admin.js [email] [password]
 *   ADMIN_EMAIL=... ADMIN_PASSWORD=... node scripts/create-admin.js
 *
 * If no password is given, a random temporary one is generated and printed.
 * Does nothing when an Admin already exists.
 */
const { PrismaClient } = require("@prisma/client");
const argon2 = require("argon2");
const crypto = require("crypto");

async function main() {
  const prisma = new PrismaClient();
  try {
    const existingAdmins = await prisma.user.count({
      where: { role: "ADMIN" },
    });
    if (existingAdmins > 0) {
      console.log(
        `An Admin already exists (${existingAdmins}). Nothing to do.`,
      );
      return;
    }

    const email = (
      process.argv[2] || process.env.ADMIN_EMAIL || "admin@erp.local").trim().toLowerCase();
    const chosen = process.argv[3] || process.env.ADMIN_PASSWORD;
    const password =
      chosen ||
      crypto.randomBytes(9).toString("base64url");

    const passwordHash = await argon2.hash(password);
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        role: "ADMIN",
        isActive: true,
        emailVerified: true,
        // A printed password is temporary
        mustChangePassword: !chosen,
      },
    });

    console.log(`Created Admin: ${user.email}`);
    console.log(`Temporary password: ${password}`);
    console.log(chosen ? "You can now sign in." : "You will be asked to replace it at first sign-in.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
