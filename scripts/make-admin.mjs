#!/usr/bin/env node
// Promotes an existing user to admin. Usage:
//   node scripts/make-admin.mjs you@example.com
// Re-run to confirm: idempotent.
import "dotenv/config";
import mongoose from "mongoose";

const email = process.argv[2];
if (!email) {
  console.error("Usage: node scripts/make-admin.mjs <email>");
  process.exit(1);
}

const uri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/dwindle";
await mongoose.connect(uri);

const User = mongoose.connection.collection("users");
const lowered = email.toLowerCase();
const result = await User.updateOne(
  { email: lowered },
  { $set: { role: "admin", verified: true, "verification.status": "verified" } }
);

if (result.matchedCount === 0) {
  console.error(`No user with email ${lowered}. Register first, then re-run.`);
  process.exitCode = 1;
} else {
  console.log(
    `Promoted ${lowered} to admin (matched=${result.matchedCount}, modified=${result.modifiedCount}).`
  );
}

await mongoose.disconnect();
