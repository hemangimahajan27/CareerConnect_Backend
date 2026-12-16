// Database verification: checks the data directly in MongoDB (not through the API).
// Usage: npm run verify-db
require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const User = require("../models/User");
const Company = require("../models/Company");
const Job = require("../models/Job");
const Candidate = require("../models/Candidate");
const Application = require("../models/Application");

let problems = 0;
const report = (name, bad) => { console.log(`${bad.length ? "PROBLEM" : "ok     "} ${name}${bad.length ? ` (${bad.length}): ${bad.slice(0, 5).join(", ")}` : ""}`); if (bad.length) problems++; };

(async () => {
  await connectDB();
  const [users, companies, jobs, candidates, apps] = await Promise.all([User.find(), Company.find(), Job.find(), Candidate.find(), Application.find()]);
  console.log(`Counts: ${users.length} users, ${companies.length} companies, ${jobs.length} jobs, ${candidates.length} candidates, ${apps.length} applications\n`);

  const userIds = new Set(users.map((u) => u.id)), companyIds = new Set(companies.map((c) => c.id)), jobIds = new Set(jobs.map((j) => j.id));
  report("every job points to an existing company", jobs.filter((j) => !companyIds.has(String(j.company))).map((j) => j.title));
  report("every job points to an existing recruiter or admin", jobs.filter((j) => !userIds.has(String(j.recruiterId)) || !["recruiter", "admin"].includes(users.find((u) => u.id === String(j.recruiterId))?.role)).map((j) => j.title));
  report("every application points to an existing job", apps.filter((a) => !jobIds.has(String(a.jobId))).map((a) => a.email));
  report("every application points to an existing candidate user", apps.filter((a) => !userIds.has(String(a.userId))).map((a) => a.email));
  report("no user applied to the same job twice", Object.entries(apps.reduce((m, a) => ((m[`${a.userId}:${a.jobId}`] = (m[`${a.userId}:${a.jobId}`] || 0) + 1), m), {})).filter(([, n]) => n > 1).map(([k]) => k));
  report("candidate userId / createdBy references are valid", candidates.filter((c) => (c.userId && !userIds.has(String(c.userId))) || (c.createdBy && !userIds.has(String(c.createdBy)))).map((c) => c.email));
  report("emails are lowercase and unique (users)", users.filter((u, i) => u.email !== u.email.toLowerCase() || users.findIndex((x) => x.email === u.email) !== i).map((u) => u.email));
  report("emails are lowercase and unique (candidates)", candidates.filter((c, i) => c.email !== c.email.toLowerCase() || candidates.findIndex((x) => x.email === c.email) !== i).map((c) => c.email));
  report("passwords are bcrypt hashes", users.length ? (await User.find().select("+password")).filter((u) => !/^\$2[aby]\$/.test(u.password)).map((u) => u.email) : []);
  report("jobs: salaryMax >= salaryMin and experienceMax >= experienceMin", jobs.filter((j) => j.salaryMax < j.salaryMin || j.experienceMax < j.experienceMin).map((j) => j.title));
  const all = [...users, ...companies, ...jobs, ...candidates, ...apps];
  report("timestamps: updatedAt >= createdAt everywhere", all.filter((d) => d.updatedAt < d.createdAt).map((d) => d.id));
  console.log(problems ? `\n${problems} check(s) reported problems` : "\nAll database checks passed");
  await mongoose.disconnect();
  process.exit(problems ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
