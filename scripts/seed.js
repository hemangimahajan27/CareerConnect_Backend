require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const connectDB = require("../config/db");
const User = require("../models/User");
const Company = require("../models/Company");
const Job = require("../models/Job");
const Candidate = require("../models/Candidate");
const Application = require("../models/Application");

// DEMO accounts for local learning only.
const DEMO = [
  { name: "Admin User", email: "admin@careerconnect.test", password: "Admin@12345", role: "admin" },
  { name: "Riya Recruiter", email: "recruiter1@careerconnect.test", password: "Recruit@12345", role: "recruiter" },
  { name: "Rahul Recruiter", email: "recruiter2@careerconnect.test", password: "Recruit@12345", role: "recruiter" },
  { name: "Asha Candidate", email: "asha@careerconnect.test", password: "Candidate@123", role: "candidate" },
  { name: "Vikram Candidate", email: "vikram@careerconnect.test", password: "Candidate@123", role: "candidate" },
  { name: "Neha Candidate", email: "neha@careerconnect.test", password: "Candidate@123", role: "candidate" },
];

const companies = [
  { name: "Tech Solutions", industry: "IT Services", location: "Pune" },
  { name: "CloudNine Labs", industry: "Cloud", location: "Bangalore" },
  { name: "FinEdge", industry: "FinTech", location: "Mumbai" },
  { name: "DataWave", industry: "Analytics", location: "Hyderabad" },
];

// [title, companyIdx, location, type, salMin, salMax, expMin, expMax, skills, recruiterIdx]
const jobRows = [
  ["MERN Stack Developer", 0, "Pune", "Full-time", 600000, 1200000, 1, 3, ["MongoDB", "Express", "React", "Node.js"], 0],
  ["React Developer", 1, "Bangalore", "Full-time", 700000, 1400000, 2, 4, ["React", "JavaScript", "CSS"], 0],
  ["Node.js Backend Engineer", 1, "Bangalore", "Full-time", 800000, 1600000, 2, 5, ["Node.js", "Express", "MongoDB"], 0],
  ["Frontend Intern", 0, "Pune", "Internship", 120000, 240000, 0, 0, ["HTML", "CSS", "React"], 0],
  ["Full Stack Developer", 2, "Mumbai", "Full-time", 900000, 1800000, 3, 6, ["React", "Node.js", "SQL"], 1],
  ["Data Analyst", 3, "Hyderabad", "Full-time", 500000, 1000000, 1, 3, ["SQL", "Python", "Excel"], 1],
  ["DevOps Engineer", 1, "Remote", "Remote", 1000000, 2000000, 3, 7, ["Docker", "AWS", "CI/CD"], 1],
  ["UI/UX Designer", 2, "Mumbai", "Contract", 600000, 1100000, 2, 5, ["Figma", "Design Systems"], 1],
  ["MongoDB Database Admin", 3, "Hyderabad", "Part-time", 400000, 800000, 2, 4, ["MongoDB", "Indexes"], 1],
  ["JavaScript Developer", 0, "Pune", "Contract", 500000, 1000000, 1, 3, ["JavaScript", "TypeScript"], 0],
  ["QA Automation Engineer", 2, "Mumbai", "Full-time", 600000, 1200000, 2, 4, ["Cypress", "Jest"], 1],
  ["Technical Writer", 3, "Remote", "Remote", 400000, 900000, 1, 4, ["Writing", "Markdown"], 0],
];

(async () => {
  await connectDB();
  await Promise.all([User, Company, Job, Candidate, Application].map((m) => m.deleteMany({})));

  const users = [];
  for (const u of DEMO) users.push(await User.create({ ...u, password: await bcrypt.hash(u.password, 12) }));
  const recruiters = users.filter((u) => u.role === "recruiter");
  const cands = users.filter((u) => u.role === "candidate");

  const comps = await Company.insertMany(companies);
  const jobs = await Job.insertMany(
    jobRows.map(([title, c, location, employmentType, salaryMin, salaryMax, experienceMin, experienceMax, skills, r], i) => ({
      title, company: comps[c]._id, location, employmentType, salaryMin, salaryMax, experienceMin, experienceMax, skills,
      recruiterId: recruiters[r]._id, status: i === 11 ? "closed" : "open",
      description: `${title} at ${comps[c].name}.`,
    }))
  );

  const statuses = ["Applied", "Shortlisted", "Interview", "Selected", "Rejected"];
  const names = ["Priya Sharma", "Arjun Mehta", "Sneha Patil", "Rohan Desai", "Kavya Nair", "Aditya Rao", "Isha Kulkarni", "Manish Gupta", "Pooja Joshi", "Karan Singh"];
  await Candidate.insertMany(
    names.map((name, i) => ({
      name, email: `${name.split(" ")[0].toLowerCase()}@example.com`, phone: `98765432${10 + i}`,
      position: jobs[i % jobs.length].title, experience: (i % 6) + 1, location: ["Pune", "Mumbai", "Bangalore"][i % 3],
      skills: jobs[i % jobs.length].skills, status: statuses[i % 5],
    }))
  );

  await Application.create({ userId: cands[0]._id, jobId: jobs[0]._id, name: cands[0].name, email: cands[0].email, phone: "9876500001", experience: 2, location: "Pune", resumeFilename: "asha.pdf", coverLetter: "I love building MERN apps." });

  console.log(`Seeded: ${users.length} users, ${comps.length} companies, ${jobs.length} jobs, ${names.length} candidates, 1 application`);
  console.log("\nDemo logins (local use only):");
  DEMO.forEach((u) => console.log(`  ${u.role.padEnd(10)} ${u.email.padEnd(32)} ${u.password}`));
  await mongoose.disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
