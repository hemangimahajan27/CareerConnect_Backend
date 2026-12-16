// Creates the FIRST administrator in a fresh (production) database. Safe to run: it never deletes anything.
// `npm run seed` wipes the database and must NEVER be run in production; use this instead.
//
//   PowerShell:  $env:ADMIN_NAME="Site Admin"; $env:ADMIN_EMAIL="you@yourdomain.com"; $env:ADMIN_PASSWORD="<long unique password>"; npm run create-admin
//   bash:        ADMIN_NAME="Site Admin" ADMIN_EMAIL=you@yourdomain.com ADMIN_PASSWORD='<long unique password>' npm run create-admin
require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const { registerUser } = require("../services/authService");

(async () => {
  const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_NAME || !ADMIN_EMAIL || !ADMIN_PASSWORD) throw new Error("Set ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD (see the comment at the top of this file).");
  await connectDB();
  const user = await registerUser({ name: ADMIN_NAME, email: ADMIN_EMAIL, password: ADMIN_PASSWORD }, "admin");
  console.log(`Admin created: ${user.email} (id ${user._id}). Remove ADMIN_PASSWORD from your shell history/environment now.`);
  await mongoose.disconnect();
})().catch((e) => { console.error("create-admin failed:", e.message, e.details ? JSON.stringify(e.details) : ""); process.exit(1); });
