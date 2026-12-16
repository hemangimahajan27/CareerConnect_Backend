// Creates / synchronises the indexes declared in the models. Run once per environment after deploying:  npm run indexes
// (Production boots with autoIndex disabled so a restart never triggers a slow index build.)
require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const models = ["User", "Company", "Job", "Candidate", "Application"].map((n) => require(`../models/${n}`));

(async () => {
  await connectDB();
  for (const M of models) {
    await M.syncIndexes(); // creates missing indexes AND drops indexes that are no longer declared in the schema
    const idx = await M.collection.indexes();
    console.log(`${M.modelName}: ${idx.map((i) => i.name).join(", ")}`);
  }
  await mongoose.disconnect();
})().catch((e) => { console.error("Index creation failed:", e.message); process.exit(1); });
