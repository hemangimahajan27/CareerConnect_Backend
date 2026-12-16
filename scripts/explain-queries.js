// Query review: runs explain("executionStats") for the queries the app makes most and reports whether an index is used.
// Usage: npm run explain     (needs a seeded database; with only a few documents everything is fast, so look at the STAGE, not the time)
require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const Job = require("../models/Job");
const Candidate = require("../models/Candidate");
const Application = require("../models/Application");
const User = require("../models/User");

const stages = (plan, out = []) => { if (!plan) return out; out.push(plan.stage + (plan.indexName ? `(${plan.indexName})` : "")); stages(plan.inputStage, out); (plan.inputStages || []).forEach((p) => stages(p, out)); return out; };

async function show(label, cursor) {
  const ex = await cursor.explain("executionStats");
  const s = ex.executionStats, chain = stages(ex.queryPlanner.winningPlan).join(" > ");
  const scan = chain.includes("COLLSCAN"), blocking = chain.includes("SORT") && !chain.includes("SORT_KEY_GENERATOR") ? " (in-memory SORT)" : "";
  console.log(`${scan ? "SCAN " : "INDEX"}  ${label}\n        plan: ${chain}${blocking}\n        returned ${s.nReturned}, examined ${s.totalDocsExamined} docs / ${s.totalKeysExamined} keys, ${s.executionTimeMillis} ms`);
}

(async () => {
  await connectDB();
  const someRecruiter = (await User.findOne({ role: "recruiter" }))?._id;
  const someJobIds = await Job.find().limit(3).distinct("_id");
  await show("public jobs list (open, newest first, page 1)", Job.find({ status: "open" }).sort({ createdAt: -1, _id: -1 }).limit(12));
  await show("public jobs filtered by location + type", Job.find({ status: "open", location: "Pune", employmentType: "Full-time" }).sort({ createdAt: -1, _id: -1 }).limit(12));
  await show("public jobs title search (unanchored, case-insensitive regex)", Job.find({ status: "open", title: /engineer/i }).sort({ createdAt: -1, _id: -1 }).limit(12));
  await show("recruiter's own jobs", Job.find({ recruiterId: someRecruiter }).sort({ createdAt: -1 }).limit(8));
  await show("candidates by status, newest first", Candidate.find({ status: "Applied" }).sort({ createdAt: -1 }).limit(10));
  await show("applications for a recruiter's jobs", Application.find({ jobId: { $in: someJobIds } }).limit(20));
  await show("applications of one candidate user", Application.find({ userId: someRecruiter }).limit(20));
  await show("user lookup by email (login)", User.find({ email: "asha@careerconnect.test" }));
  console.log("\nExpected: everything uses an index except the title regex, which scans only the 'open' jobs index range. At large scale replace it with a text index or Atlas Search.");
  await mongoose.disconnect();
})().catch((e) => { console.error(e.message); process.exit(1); });
