// One-time migration for databases created before Day 20: the status "Hired" was renamed "Selected".
// Safe to run more than once.   npm run migrate:statuses
require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("../config/db");

(async () => {
  await connectDB();
  for (const name of ["candidates", "applications"]) {
    const r = await mongoose.connection.collection(name).updateMany({ status: "Hired" }, { $set: { status: "Selected" } });
    console.log(`${name}: ${r.modifiedCount} document(s) changed from Hired to Selected`);
  }
  await mongoose.disconnect();
})().catch((e) => { console.error("Migration failed:", e.message); process.exit(1); });
