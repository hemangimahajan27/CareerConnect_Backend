// Run with the API started on the same machine:  npm start   then   npm run test:api
// Uses the demo accounts created by `npm run seed`.
const jwt = require("jsonwebtoken");
require("dotenv").config();

const BASE = process.env.TEST_BASE_URL || `http://localhost:${process.env.PORT || 5000}`;
let pass = 0, fail = 0;

async function call(method, path, { token, body, headers = {} } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
  let data = {};
  try { data = await res.json(); } catch {}
  return { status: res.status, data };
}
function check(name, cond, extra = "") {
  if (cond) { pass++; console.log("  ok   " + name); }
  else { fail++; console.log("  FAIL " + name + " " + extra); }
}
const login = async (email, password) => (await call("POST", "/api/auth/login", { body: { email, password } })).data.token;

(async () => {
  const stamp = Date.now();
  console.log("Registration");
  let r = await call("POST", "/api/auth/register", { body: { name: "Test User", email: `  TeSt${stamp}@Example.com `, password: "Passw0rd!", role: "admin" } });
  check("201 and role forced to candidate even if client sends admin", r.status === 201 && r.data.user.role === "candidate", JSON.stringify(r.data));
  check("email normalized to lowercase", r.data.user && r.data.user.email === `test${stamp}@example.com`);
  check("password is not returned", r.data.user && !("password" in r.data.user));
  r = await call("POST", "/api/auth/register", { body: { name: "Dup", email: `TEST${stamp}@example.com`, password: "Passw0rd!" } });
  check("duplicate email (different case) -> 409", r.status === 409);
  r = await call("POST", "/api/auth/register", { body: { email: "bad", password: "123" } });
  check("missing name / bad email / weak password -> 400 with field errors", r.status === 400 && r.data.errors.name && r.data.errors.email && r.data.errors.password);
  r = await call("POST", "/api/auth/register", { body: "{not json", headers: {} });
  check("malformed JSON -> 400", r.status === 400);

  console.log("Login");
  r = await call("POST", "/api/auth/login", { body: { email: `test${stamp}@example.com`, password: "Passw0rd!" } });
  check("valid login -> 200 with token and safe user", r.status === 200 && r.data.token && !("password" in r.data.user));
  const candToken0 = r.data.token;
  const wrongPw = await call("POST", "/api/auth/login", { body: { email: `test${stamp}@example.com`, password: "WrongPass1" } });
  const noUser = await call("POST", "/api/auth/login", { body: { email: "nobody@example.com", password: "WrongPass1" } });
  check("wrong password -> 401", wrongPw.status === 401);
  check("unknown email -> same 401 and same message (no user enumeration)", noUser.status === 401 && noUser.data.message === wrongPw.data.message);
  r = await call("POST", "/api/auth/login", { body: { email: `test${stamp}@example.com` } });
  check("missing password -> 400", r.status === 400);
  r = await call("POST", "/api/auth/login", { body: { email: { $ne: null }, password: { $ne: null } } });
  check("NoSQL operator injection rejected", r.status === 400 || r.status === 401);

  console.log("Authentication middleware");
  r = await call("GET", "/api/auth/profile");
  check("no token -> 401 NO_TOKEN", r.status === 401 && r.data.code === "NO_TOKEN");
  r = await call("GET", "/api/auth/profile", { headers: { Authorization: "Basic abc" } });
  check("non-Bearer scheme -> 401", r.status === 401 && r.data.code === "BAD_AUTH_HEADER");
  r = await call("GET", "/api/auth/profile", { token: "not.a.jwt" });
  check("garbage token -> 401 INVALID_TOKEN", r.status === 401 && r.data.code === "INVALID_TOKEN");
  r = await call("GET", "/api/auth/profile", { token: jwt.sign({ userId: "x", role: "admin" }, "wrong-secret-wrong-secret-wrong-secret") });
  check("token signed with another secret -> 401", r.status === 401 && r.data.code === "INVALID_TOKEN");
  const base = jwt.decode(candToken0);
  r = await call("GET", "/api/auth/profile", { token: jwt.sign({ userId: base.userId, role: base.role }, process.env.JWT_SECRET, { expiresIn: -10 }) });
  check("expired token -> 401 TOKEN_EXPIRED", r.status === 401 && r.data.code === "TOKEN_EXPIRED");
  r = await call("GET", "/api/auth/profile", { token: candToken0 });
  check("profile with valid token -> 200, no password", r.status === 200 && r.data.user.email === `test${stamp}@example.com` && !("password" in r.data.user));
  r = await call("GET", "/api/auth/profile", { token: jwt.sign({ userId: base.userId, role: "admin" }, process.env.JWT_SECRET) });
  check("forged role claim in a validly signed token does not elevate access (role read from DB)", r.status === 200 && r.data.user.role === "candidate");

  const admin = await login("admin@careerconnect.test", "Admin@12345");
  const rec1 = await login("recruiter1@careerconnect.test", "Recruit@12345");
  const rec2 = await login("recruiter2@careerconnect.test", "Recruit@12345");
  const asha = await login("asha@careerconnect.test", "Candidate@123");
  check("seeded demo accounts can log in (run `npm run seed` first)", admin && rec1 && rec2 && asha);

  console.log("authorize(): role matrix");
  r = await call("GET", "/api/admin/users", { token: asha });
  check("candidate -> GET /api/admin/users 403", r.status === 403);
  r = await call("GET", "/api/admin/users", { token: rec1 });
  check("recruiter -> GET /api/admin/users 403", r.status === 403);
  r = await call("GET", "/api/admin/users");
  check("anonymous -> GET /api/admin/users 401", r.status === 401);
  r = await call("GET", "/api/admin/users", { token: admin });
  check("admin -> GET /api/admin/users 200, no passwords", r.status === 200 && r.data.users.length >= 6 && r.data.users.every((u) => !("password" in u)));

  console.log("Jobs");
  r = await call("GET", "/api/jobs");
  check("public can list jobs (open only)", r.status === 200 && r.data.jobs.length === 11 && r.data.jobs.every((j) => j.status === "open") && !r.data.jobs[0].recruiterId && r.data.pagination.total === 11);
  r = await call("GET", "/api/jobs?limit=5&page=2");
  check("public jobs are paginated (limit 5, page 2 of 3)", r.status === 200 && r.data.jobs.length === 5 && r.data.pagination.page === 2 && r.data.pagination.pages === 3, JSON.stringify(r.data.pagination));
  r = await call("GET", "/api/jobs?limit=9999");
  check("limit is capped at 50", r.status === 200 && r.data.pagination.limit === 50);
  r = await call("GET", "/api/jobs?search=zzzz-no-such-job-zzzz");
  check("search with no match -> 200, empty list, total 0 (empty state)", r.status === 200 && r.data.jobs.length === 0 && r.data.pagination.total === 0);
  r = await call("GET", "/api/jobs?search=.*");
  check("regex characters in search are treated as text, not a pattern", r.status === 200 && r.data.jobs.length === 0);
  const firstJob = (await call("GET", "/api/jobs?limit=50")).data.jobs[0];
  const compName = firstJob.company.name, aSkill = firstJob.skills[0];
  r = await call("GET", `/api/jobs?search=${encodeURIComponent(compName.slice(0, 5))}`);
  check("search matches the company name", r.status === 200 && r.data.jobs.some((j) => j._id === firstJob._id), JSON.stringify(r.data.pagination));
  if (aSkill) {
    r = await call("GET", `/api/jobs?search=${encodeURIComponent(aSkill.toLowerCase())}`);
    check("search matches a skill (case-insensitive)", r.status === 200 && r.data.jobs.some((j) => j._id === firstJob._id));
    r = await call("GET", `/api/jobs?skills=${encodeURIComponent(aSkill.toUpperCase())}`);
    check("skills filter returns only jobs that have the skill", r.status === 200 && r.data.jobs.length > 0 && r.data.jobs.every((j) => j.skills.some((x) => x.toLowerCase() === aSkill.toLowerCase())));
  }
  r = await call("GET", `/api/jobs?location=${encodeURIComponent(firstJob.location.toLowerCase())}`);
  check("location filter is case-insensitive", r.status === 200 && r.data.jobs.length > 0 && r.data.jobs.every((j) => j.location.toLowerCase().includes(firstJob.location.toLowerCase())));
  r = await call("GET", "/api/jobs?experience=0&limit=50");
  check("experience filter: only jobs that accept 0 years", r.status === 200 && r.data.jobs.every((j) => j.experienceMin <= 0));
  r = await call("GET", "/api/jobs?minSalary=99999999");
  check("salary filter: nothing pays that much -> empty list", r.status === 200 && r.data.jobs.length === 0);
  r = await call("GET", "/api/jobs?minSalary=abc");
  check("invalid number in a filter -> 400 with field error", r.status === 400 && r.data.errors && r.data.errors.minSalary);
  r = await call("GET", "/api/jobs?employmentType=Full-time&limit=50");
  check("employment type filter", r.status === 200 && r.data.jobs.every((j) => j.employmentType === "Full-time"));
  r = await call("GET", "/api/jobs/locations");
  check("distinct job locations for the filter", r.status === 200 && Array.isArray(r.data.locations) && r.data.locations.length > 0);
  r = await call("GET", "/api/health");
  check("health endpoint reports db connected", r.status === 200 && r.data.db === "connected");
  r = await call("GET", "/api/jobs");
  const companyId = r.data.jobs[0].company._id;
  const newJob = { title: "Security Engineer", company: companyId, location: "Pune", employmentType: "Full-time", skills: ["JWT"], salaryMin: 1, salaryMax: 2, description: "Secure the platform and review code." };
  r = await call("POST", "/api/jobs", { token: asha, body: newJob });
  check("candidate cannot create job -> 403", r.status === 403);
  r = await call("POST", "/api/jobs", { body: newJob });
  check("anonymous cannot create job -> 401", r.status === 401);
  const rec1Id = jwt.decode(rec1).userId, rec2Id = jwt.decode(rec2).userId;
  r = await call("POST", "/api/jobs", { token: rec1, body: { ...newJob, recruiterId: rec2Id, status: "open" } });
  check("recruiter creates job; recruiterId comes from token, not body", r.status === 201 && r.data.job.recruiterId === rec1Id, JSON.stringify(r.data));
  const jobId = r.data.job._id;
  r = await call("POST", "/api/jobs", { token: rec1, body: { title: "x" } });
  check("invalid job -> 400 with field errors", r.status === 400 && r.data.errors);
  r = await call("PATCH", `/api/jobs/${jobId}`, { token: rec2, body: { title: "Hijacked" } });
  check("other recruiter cannot update my job -> 403", r.status === 403 && r.data.code === "NOT_OWNER");
  r = await call("DELETE", `/api/jobs/${jobId}`, { token: rec2 });
  check("other recruiter cannot delete my job -> 403", r.status === 403);
  r = await call("PATCH", `/api/jobs/${jobId}`, { token: rec1, body: { title: "Senior Security Engineer", recruiterId: rec2Id } });
  check("owner can update; recruiterId change ignored", r.status === 200 && r.data.job.title === "Senior Security Engineer" && r.data.job.recruiterId === rec1Id);
  r = await call("PATCH", `/api/jobs/${jobId}`, { token: admin, body: { status: "closed" } });
  check("admin can update any job", r.status === 200 && r.data.job.status === "closed");
  r = await call("GET", `/api/jobs/${jobId}`);
  check("closed job hidden from public detail -> 404", r.status === 404);
  r = await call("GET", "/api/jobs/abc123");
  check("invalid job id -> 400", r.status === 400);

  console.log("Applications");
  const openJob = (await call("GET", "/api/jobs")).data.jobs[1]._id;
  const appBody = { jobId: openJob, phone: "9876543210", experience: 2, location: "Pune", resumeFilename: "cv.pdf", coverLetter: "Hello", userId: "000000000000000000000000", name: "Fake" };
  r = await call("POST", "/api/applications", { token: rec1, body: appBody });
  check("recruiter cannot submit application -> 403", r.status === 403);
  r = await call("POST", "/api/applications", { token: admin, body: appBody });
  check("admin cannot submit application (candidate only) -> 403", r.status === 403);
  r = await call("POST", "/api/applications", { body: appBody });
  check("anonymous -> 401", r.status === 401);
  r = await call("POST", "/api/applications", { token: candToken0, body: { jobId: openJob } });
  check("missing phone/experience/cover letter -> 400", r.status === 400 && r.data.errors.phone && r.data.errors.coverLetter);
  r = await call("POST", "/api/applications", { token: candToken0, body: appBody });
  check("candidate applies -> 201; identity taken from account, not body", r.status === 201 && r.data.application.name === "Test User" && r.data.application.userId === base.userId, JSON.stringify(r.data));
  r = await call("POST", "/api/applications", { token: candToken0, body: appBody });
  check("duplicate application -> 409", r.status === 409);
  r = await call("POST", "/api/applications", { token: candToken0, body: { ...appBody, jobId: jobId } });
  check("closed job -> 409", r.status === 409 && r.data.code === "JOB_CLOSED");
  r = await call("GET", "/api/applications", { token: candToken0 });
  check("candidate sees only own applications", r.status === 200 && r.data.count === 1);
  r = await call("GET", "/api/applications", { token: admin });
  check("admin sees all applications", r.status === 200 && r.data.count >= 2);
  const ownerOfOpen = (await call("GET", `/api/jobs/mine/${openJob}`, { token: admin })).data.job.recruiterId;
  const ownerTok = ownerOfOpen === rec1Id ? rec1 : rec2, otherTok = ownerOfOpen === rec1Id ? rec2 : rec1;
  r = await call("GET", "/api/applications", { token: ownerTok });
  check("job owner sees applications for their job", r.data.applications.some((a) => a.email === `test${stamp}@example.com`));
  r = await call("GET", "/api/applications", { token: otherTok });
  check("other recruiter does not see them", !r.data.applications.some((a) => a.email === `test${stamp}@example.com`));
  const appId = (await call("GET", "/api/applications", { token: admin })).data.applications.find((a) => a.email === `test${stamp}@example.com`)._id;
  r = await call("PATCH", `/api/applications/${appId}/status`, { token: otherTok, body: { status: "Shortlisted" } });
  check("non-owner recruiter cannot change status -> 403", r.status === 403);
  r = await call("PATCH", `/api/applications/${appId}/status`, { token: ownerTok, body: { status: "Shortlisted" } });
  check("owner recruiter can change status", r.status === 200 && r.data.application.status === "Shortlisted");

  console.log("Candidates (staff only)");
  r = await call("GET", "/api/candidates", { token: asha });
  check("candidate cannot list candidates -> 403", r.status === 403);
  r = await call("GET", "/api/candidates?search=mern&limit=5", { token: rec1 });
  check("recruiter can list with pagination", r.status === 200 && r.data.pagination.limit === 5);
  const seededCand = (await call("GET", "/api/candidates?search=priya", { token: admin })).data.candidates[0];
  r = await call("DELETE", `/api/candidates/${seededCand._id}`, { token: rec1 });
  check("recruiter cannot delete a candidate they did not add and who did not apply to them -> 403", r.status === 403);

  console.log("Candidates: create and experience filter");
  const cEmail = `cand${stamp}@example.com`;
  const cBody = { name: "Created Candidate", email: cEmail, phone: "9876543210", position: "React Developer", experience: 4, location: "Pune", skills: "React, Node.js" };
  r = await call("POST", "/api/candidates", { token: asha, body: cBody });
  check("candidate cannot create candidate records -> 403", r.status === 403);
  r = await call("POST", "/api/candidates", { body: cBody });
  check("anonymous cannot create candidate records -> 401", r.status === 401);
  r = await call("POST", "/api/candidates", { token: rec1, body: cBody });
  check("recruiter creates candidate -> 201, skills string split into array", r.status === 201 && r.data.candidate.status === "Applied" && r.data.candidate.skills.length === 2, JSON.stringify(r.data));
  const newCandId = r.data.candidate._id;
  r = await call("POST", "/api/candidates", { token: rec1, body: { ...cBody, email: cEmail.toUpperCase() } });
  check("duplicate email -> 409 with email error", r.status === 409 && r.data.errors && r.data.errors.email);
  r = await call("POST", "/api/candidates", { token: rec1, body: { name: "X", email: "bad", experience: 99 } });
  check("invalid candidate -> 400 with field errors", r.status === 400 && r.data.errors.email && r.data.errors.experience);
  r = await call("POST", "/api/candidates", { token: rec1, body: { ...cBody, name: "Second Candidate", email: `x${stamp}@example.com`, userId: "000000000000000000000000", _id: "000000000000000000000000" } });
  check("userId and _id from the client are ignored", r.status === 201 && r.data.candidate.userId === null && r.data.candidate._id !== "000000000000000000000000");
  r = await call("GET", "/api/candidates?experienceMin=4&experienceMax=4&limit=50", { token: rec1 });
  check("experience filter returns only matching candidates", r.status === 200 && r.data.candidates.length > 0 && r.data.candidates.every((c) => c.experience === 4));
  r = await call("GET", "/api/candidates?experienceMin=abc", { token: rec1 });
  check("non-numeric experience filter -> 400", r.status === 400);
  for (const st of ["Shortlisted", "Interview", "Selected"]) {
    r = await call("PATCH", `/api/candidates/${newCandId}`, { token: rec1, body: { status: st } });
    check(`status -> ${st} persisted`, r.status === 200 && r.data.candidate.status === st);
  }
  r = await call("GET", "/api/candidates?search=Created%20Candidate", { token: rec1 });
  check("status change is stored in the database (re-read)", r.data.candidates[0] && r.data.candidates[0].status === "Selected");
  r = await call("PATCH", `/api/candidates/${newCandId}`, { token: rec1, body: { status: "Nope" } });
  check("invalid status -> 400", r.status === 400);

  console.log("Day 17: job management list");
  r = await call("GET", "/api/jobs/mine?limit=3&page=1&sort=title", { token: admin });
  check("managed jobs: pagination + sort by title", r.status === 200 && r.data.jobs.length === 3 && r.data.pagination.pages > 1 && r.data.jobs[0].title <= r.data.jobs[1].title);
  r = await call("GET", "/api/jobs/mine?search=react&status=open", { token: admin });
  check("managed jobs: search and status filter combine", r.status === 200 && r.data.jobs.length > 0 && r.data.jobs.every((j) => /react/i.test(j.title) && j.status === "open"));
  r = await call("GET", "/api/jobs/mine?location=pune&employmentType=Contract", { token: admin });
  check("managed jobs: location + type filter combine", r.data.jobs.every((j) => /pune/i.test(j.location) && j.employmentType === "Contract"));
  r = await call("GET", "/api/jobs/mine?status=closed", { token: rec1 });
  check("recruiter sees own closed jobs", r.status === 200 && r.data.jobs.every((j) => j.recruiterId === rec1Id));
  r = await call("GET", "/api/jobs/mine", { token: asha });
  check("candidate cannot use managed job list -> 403", r.status === 403);
  r = await call("GET", `/api/jobs/mine/${jobId}`, { token: rec2 });
  check("other recruiter cannot open managed details of my job -> 403", r.status === 403);
  r = await call("GET", `/api/jobs/mine/${jobId}`, { token: rec1 });
  check("owner opens closed job details", r.status === 200 && r.data.job.status === "closed");

  console.log("Day 17: job update and delete, timestamps");
  const before = (await call("GET", `/api/jobs/mine/${jobId}`, { token: rec1 })).data.job;
  await new Promise((x) => setTimeout(x, 30));
  r = await call("PATCH", `/api/jobs/${jobId}`, { token: rec1, body: { location: "Nagpur", salaryMin: 111, salaryMax: 222, skills: ["Go", "Rust"], status: "open" } });
  check("edit location, salary, skills, status", r.status === 200 && r.data.job.location === "Nagpur" && r.data.job.salaryMax === 222 && r.data.job.skills.join() === "Go,Rust" && r.data.job.status === "open");
  const after = (await call("GET", `/api/jobs/mine/${jobId}`, { token: rec1 })).data.job;
  check("re-read confirms stored values; updatedAt moved, createdAt unchanged", after.location === "Nagpur" && new Date(after.updatedAt) > new Date(before.updatedAt) && after.createdAt === before.createdAt);
  r = await call("PATCH", `/api/jobs/${jobId}`, { token: rec1, body: { salaryMin: 500, salaryMax: 100 } });
  check("salaryMax < salaryMin -> 400", r.status === 400 && r.data.errors.salaryMax);
  r = await call("DELETE", `/api/jobs/${jobId}`, { token: asha });
  check("candidate cannot delete job -> 403", r.status === 403);
  r = await call("DELETE", `/api/jobs/${jobId}`, { token: rec1 });
  check("owner deletes job -> 200", r.status === 200);
  r = await call("GET", `/api/jobs/mine/${jobId}`, { token: rec1 });
  check("deleted job -> 404", r.status === 404);
  r = await call("DELETE", `/api/jobs/${jobId}`, { token: rec1 });
  check("deleting again -> 404", r.status === 404);

  console.log("Day 17: candidate CRUD, filters, ownership");
  r = await call("GET", `/api/candidates/${newCandId}`, { token: rec1 });
  check("detail view works and canManage is true for creator", r.status === 200 && r.data.candidate.canManage === true);
  r = await call("GET", `/api/candidates/${newCandId}`, { token: rec2 });
  check("another recruiter can view but canManage is false", r.status === 200 && r.data.candidate.canManage === false);
  r = await call("PATCH", `/api/candidates/${newCandId}`, { token: rec2, body: { location: "Hacked" } });
  check("another recruiter cannot edit -> 403", r.status === 403 && r.data.code === "NOT_OWNER");
  r = await call("DELETE", `/api/candidates/${newCandId}`, { token: rec2 });
  check("another recruiter cannot delete -> 403", r.status === 403);
  r = await call("PATCH", `/api/candidates/${newCandId}`, { token: rec1, body: { location: "Bangalore", experience: 7, skills: "Vue, Pinia", phone: "9000000000" } });
  check("creator edits candidate fields", r.status === 200 && r.data.candidate.location === "Bangalore" && r.data.candidate.experience === 7 && r.data.candidate.skills.length === 2);
  r = await call("PATCH", `/api/candidates/${newCandId}`, { token: rec1, body: { email: "priya@example.com" } });
  check("edit to an existing email -> 409", r.status === 409);
  r = await call("PATCH", `/api/candidates/${newCandId}`, { token: rec1, body: { createdBy: rec2Id, userId: rec2Id } });
  check("createdBy / userId cannot be changed by client (nothing to update -> 400)", r.status === 400);
  r = await call("GET", "/api/candidates?search=Bangalore&limit=50", { token: rec1 });
  check("search by location text", r.data.candidates.some((c) => c._id === newCandId));
  r = await call("GET", "/api/candidates?search=Vue", { token: rec1 });
  check("search by skill", r.data.candidates.some((c) => c._id === newCandId));
  r = await call("GET", `/api/candidates?search=${cEmail.split("@")[0]}`, { token: rec1 });
  check("search by email", r.data.candidates.some((c) => c._id === newCandId));
  r = await call("GET", "/api/candidates?location=bangalore&experienceMin=6&experienceMax=8&status=Selected&limit=50", { token: rec1 });
  check("location + min/max experience + status work together", r.data.candidates.some((c) => c._id === newCandId) && r.data.candidates.every((c) => /bangalore/i.test(c.location) && c.experience >= 6 && c.experience <= 8 && c.status === "Selected"));
  r = await call("GET", "/api/candidates?sort=-experience&limit=50", { token: rec1 });
  check("sort by experience descending", r.data.candidates.every((c, i, a) => i === 0 || a[i - 1].experience >= c.experience));
  r = await call("GET", "/api/candidates/abc123", { token: rec1 });
  check("invalid ObjectId -> 400", r.status === 400 && r.data.code === "INVALID_ID");
  r = await call("GET", "/api/candidates/000000000000000000000000", { token: rec1 });
  check("valid but unknown id -> 404", r.status === 404);
  r = await call("DELETE", `/api/candidates/${newCandId}`, { token: rec1 });
  check("creator deletes candidate", r.status === 200);
  r = await call("GET", `/api/candidates/${newCandId}`, { token: rec1 });
  check("deleted candidate -> 404", r.status === 404);
  r = await call("GET", "/api/candidates?limit=50", { token: rec1 });
  const withApp = r.data.candidates.find((c) => c.email === `test${stamp}@example.com`);
  check("recruiter who owns the job can manage the applicant (canManage)", withApp && (ownerTok === rec1 ? withApp.canManage === true : withApp.canManage === false));

  console.log("Day 17: candidate's own profile");
  const vik = await login("vikram@careerconnect.test", "Candidate@123");
  r = await call("GET", "/api/candidates/me", { token: vik });
  check("no profile yet -> 404", r.status === 404);
  r = await call("PATCH", "/api/candidates/me", { token: vik, body: { phone: "9111111111", position: "Tester", experience: 3, location: "Pune", skills: "Cypress", status: "Selected", email: "evil@x.com", name: "Evil" } });
  check("candidate creates own profile; name/email from account, status ignored", r.status === 201 && r.data.candidate.name === "Vikram Candidate" && r.data.candidate.email === "vikram@careerconnect.test" && r.data.candidate.status === "Applied");
  r = await call("PATCH", "/api/candidates/me", { token: vik, body: { location: "Mumbai" } });
  check("candidate updates own profile", r.status === 200 && r.data.candidate.location === "Mumbai");
  r = await call("GET", "/api/candidates/me", { token: rec1 });
  check("recruiter cannot use /candidates/me -> 403", r.status === 403);

  console.log("Day 17: companies CRUD");
  r = await call("GET", "/api/companies?search=tech&sort=-name");
  check("company search (public)", r.status === 200 && r.data.companies.length > 0 && r.data.companies.every((c) => /tech/i.test(c.name + c.industry + c.location)));
  r = await call("POST", "/api/companies", { token: asha, body: { name: "Nope" } });
  check("candidate cannot create company -> 403", r.status === 403);
  r = await call("POST", "/api/companies", { token: rec1, body: { name: `Acme ${stamp}`, industry: "Retail", location: "Delhi" } });
  check("recruiter creates company (controlled)", r.status === 201);
  const compId = r.data.company._id;
  r = await call("POST", "/api/companies", { token: rec1, body: { name: `ACME ${stamp}`.toLowerCase() === `acme ${stamp}` ? `Acme ${stamp}` : "x" } });
  check("duplicate company name -> 409", r.status === 409 && r.data.errors.name);
  r = await call("POST", "/api/companies", { token: rec1, body: { industry: "x" } });
  check("missing company name -> 400", r.status === 400);
  r = await call("PATCH", `/api/companies/${compId}`, { token: rec1, body: { location: "Goa" } });
  check("recruiter cannot edit company -> 403", r.status === 403);
  r = await call("PATCH", `/api/companies/${compId}`, { token: admin, body: { name: "Tech Solutions" } });
  check("rename company to an existing name -> 409", r.status === 409 && r.data.errors.name);
  r = await call("PATCH", `/api/companies/${compId}`, { token: admin, body: { location: "Goa", website: "https://acme.test" } });
  check("admin edits company", r.status === 200 && r.data.company.location === "Goa");
  r = await call("GET", `/api/companies/${compId}`);
  check("company detail with jobCount", r.status === 200 && r.data.company.jobCount === 0 && r.data.company.location === "Goa");
  const jr = await call("POST", "/api/jobs", { token: rec1, body: { title: "Temp Job", company: compId, location: "Goa", description: "Temporary job for the CRUD test." } });
  r = await call("DELETE", `/api/companies/${compId}`, { token: admin });
  check("company with jobs cannot be deleted -> 409", r.status === 409 && r.data.code === "HAS_JOBS");
  await call("DELETE", `/api/jobs/${jr.data.job._id}`, { token: rec1 });
  r = await call("DELETE", `/api/companies/${compId}`, { token: rec1 });
  check("recruiter cannot delete company -> 403", r.status === 403);
  r = await call("DELETE", `/api/companies/${compId}`, { token: admin });
  check("admin deletes company", r.status === 200);
  r = await call("GET", `/api/companies/${compId}`);
  check("deleted company -> 404", r.status === 404);

  console.log("Day 17: applications");
  r = await call("GET", "/api/applications?status=Shortlisted&limit=5", { token: admin });
  check("applications: status filter + pagination", r.status === 200 && r.data.applications.every((a) => a.status === "Shortlisted") && r.data.pagination.limit === 5);
  r = await call("GET", `/api/applications?jobId=${openJob}`, { token: ownerTok });
  check("applications: filter by job for the owner", r.status === 200 && r.data.applications.every((a) => a.jobId._id === openJob));
  r = await call("DELETE", `/api/applications/${appId}`, { token: rec1 });
  check("recruiter cannot withdraw a candidate application -> 403", r.status === 403);
  const nev = await login("neha@careerconnect.test", "Candidate@123");
  r = await call("DELETE", `/api/applications/${appId}`, { token: nev });
  check("other candidate cannot withdraw it -> 403", r.status === 403);

  console.log("Admin management");
  r = await call("POST", "/api/admin/users", { token: admin, body: { name: "New Recruiter", email: `rec${stamp}@example.com`, password: "Recruit123", role: "recruiter" } });
  check("admin creates recruiter account", r.status === 201 && r.data.user.role === "recruiter");
  const newUserId = r.data.user.id;
  r = await call("PATCH", `/api/admin/users/${newUserId}`, { token: admin, body: { isActive: false } });
  check("admin deactivates user", r.status === 200 && r.data.user.isActive === false);
  r = await call("POST", "/api/auth/login", { body: { email: `rec${stamp}@example.com`, password: "Recruit123" } });
  check("deactivated user cannot log in -> 403", r.status === 403 && r.data.code === "ACCOUNT_INACTIVE");
  const adminId = jwt.decode(admin).userId;
  r = await call("PATCH", `/api/admin/users/${adminId}`, { token: admin, body: { isActive: false } });
  check("admin cannot deactivate themselves -> 400", r.status === 400);
  // deactivate the live test candidate: their existing token must stop working immediately
  const testUserId = base.userId;
  await call("PATCH", `/api/admin/users/${testUserId}`, { token: admin, body: { isActive: false } });
  r = await call("GET", "/api/auth/profile", { token: candToken0 });
  check("token of a deactivated user stops working immediately -> 403", r.status === 403);

  console.log("Day 18: candidate account, login, user info, jobs and applications");
  const mk = async (label, role) => {
    const email = `${label}-${stamp}@example.com`;
    if (role === "candidate") {
      const reg = await call("POST", "/api/auth/register", { body: { name: `${label} user`, email, password: "Passw0rd!" } });
      check(`register ${label} -> 201 candidate`, reg.status === 201 && reg.data.user.role === "candidate");
    } else {
      const reg = await call("POST", "/api/admin/users", { token: admin, body: { name: `${label} user`, email, password: "Passw0rd!", role } });
      check(`admin creates ${label} (${role})`, reg.status === 201 && reg.data.user.role === role);
    }
    const lg = await call("POST", "/api/auth/login", { body: { email, password: "Passw0rd!" } });
    check(`login ${label} succeeds with user info`, lg.status === 200 && lg.data.token && lg.data.user.role === role && !("password" in lg.data.user) && !("tokenVersion" in lg.data.user));
    return { email, token: lg.data.token, id: lg.data.user.id };
  };
  const candA = await mk("candidate-a", "candidate");
  const candB = await mk("candidate-b", "candidate");
  r = await call("GET", "/api/auth/profile", { token: candA.token });
  check("candidate profile loads (name, email, role)", r.status === 200 && r.data.user.name === "candidate-a user" && r.data.user.role === "candidate");
  r = await call("GET", "/api/jobs");
  check("candidate can view jobs", r.status === 200 && r.data.jobs.length > 0);
  r = await call("GET", "/api/applications", { token: candA.token });
  check("candidate can view own applications (none yet)", r.status === 200 && r.data.count === 0);

  console.log("Day 18: recruiter and admin access");
  r = await call("GET", "/api/auth/profile", { token: rec1 });
  check("recruiter profile role", r.data.user.role === "recruiter");
  check("recruiter can manage jobs", (await call("GET", "/api/jobs/mine", { token: rec1 })).status === 200);
  check("recruiter can list candidates", (await call("GET", "/api/candidates", { token: rec1 })).status === 200);
  check("recruiter can review applications", (await call("GET", "/api/applications", { token: rec1 })).status === 200);
  check("recruiter cannot reach admin users", (await call("GET", "/api/admin/users", { token: rec1 })).status === 403);
  check("admin profile role", (await call("GET", "/api/auth/profile", { token: admin })).data.user.role === "admin");
  check("admin can list companies and users", (await call("GET", "/api/companies")).status === 200 && (await call("GET", "/api/admin/users", { token: admin })).status === 200);
  check("admin can manage all jobs", (await call("GET", "/api/jobs/mine", { token: admin })).status === 200);

  console.log("Day 18: candidate permission test (direct API calls)");
  const denied = [
    ["GET", "/api/admin/users", "admin users (/admin/users)"],
    ["POST", "/api/admin/users", "create account"],
    ["GET", "/api/jobs/mine", "managed jobs (/recruiter/jobs)"],
    ["POST", "/api/jobs", "create job"],
    ["GET", "/api/candidates", "candidate list"],
    ["POST", "/api/candidates", "create candidate"],
    ["POST", "/api/companies", "create company"],
  ];
  for (const [m, path, label] of denied) {
    const withToken = await call(m, path, { token: candA.token, body: m === "GET" ? undefined : {} });
    const without = await call(m, path, { body: m === "GET" ? undefined : {} });
    check(`candidate -> ${label}: 403; anonymous: 401`, withToken.status === 403 && without.status === 401, `${withToken.status}/${without.status}`);
  }

  console.log("Day 18: recruiter ownership test (Recruiter A vs B)");
  const recA = await mk("recruiter-a", "recruiter");
  const recB = await mk("recruiter-b", "recruiter");
  r = await call("POST", "/api/jobs", { token: recA.token, body: { title: "Recruiter A Job", company: companyId, location: "Pune", description: "Owned by recruiter A.", recruiterId: recB.id } });
  check("Recruiter A creates a job; owner is A even though the body named B", r.status === 201 && r.data.job.recruiterId === recA.id);
  const aJob = r.data.job._id;
  r = await call("PATCH", `/api/jobs/${aJob}`, { token: recB.token, body: { title: "B takes over", status: "closed" } });
  check("Recruiter B cannot modify A's job -> 403 NOT_OWNER", r.status === 403 && r.data.code === "NOT_OWNER");
  check("Recruiter B cannot delete A's job -> 403", (await call("DELETE", `/api/jobs/${aJob}`, { token: recB.token })).status === 403);
  check("Recruiter B cannot open A's managed details -> 403", (await call("GET", `/api/jobs/mine/${aJob}`, { token: recB.token })).status === 403);
  r = await call("GET", "/api/jobs/mine?limit=50", { token: recB.token });
  check("A's job is not in B's managed list", r.status === 200 && !r.data.jobs.some((j) => j._id === aJob));
  r = await call("GET", `/api/jobs/mine/${aJob}`, { token: recA.token });
  check("A's job is unchanged after B's attempts", r.data.job.title === "Recruiter A Job" && r.data.job.status === "open");
  check("Recruiter A can modify own job", (await call("PATCH", `/api/jobs/${aJob}`, { token: recA.token, body: { location: "Nagpur" } })).status === 200);
  check("Admin can modify any job", (await call("PATCH", `/api/jobs/${aJob}`, { token: admin, body: { location: "Pune" } })).status === 200);

  console.log("Day 18: candidate application privacy (Candidate A vs B)");
  r = await call("POST", "/api/applications", { token: candA.token, body: { jobId: aJob, phone: "9876543210", experience: 1, coverLetter: "Candidate A applying" } });
  check("Candidate A submits an application", r.status === 201);
  const appA = r.data.application._id;
  r = await call("GET", `/api/applications/${appA}`, { token: candB.token });
  check("Candidate B cannot read A's application -> 403 NOT_OWNER", r.status === 403 && r.data.code === "NOT_OWNER" && !r.data.application);
  r = await call("GET", "/api/applications", { token: candB.token });
  check("A's application is not in B's list", r.status === 200 && r.data.count === 0);
  check("Candidate B cannot change A's application status -> 403", (await call("PATCH", `/api/applications/${appA}/status`, { token: candB.token, body: { status: "Selected" } })).status === 403);
  check("Candidate B cannot withdraw A's application -> 403", (await call("DELETE", `/api/applications/${appA}`, { token: candB.token })).status === 403);
  r = await call("PATCH", `/api/applications/${appA}`, { token: recA.token, body: { recruiterNotes: "Strong portfolio", status: "Under Review" } });
  check("owner recruiter sets a private note and status 'Under Review' via PATCH /api/applications/:id", r.status === 200 && r.data.application.recruiterNotes === "Strong portfolio" && r.data.application.status === "Under Review", JSON.stringify(r.data));
  r = await call("GET", `/api/applications/${appA}`, { token: candA.token });
  check("candidate sees the new status but NOT the recruiter note", r.status === 200 && r.data.application.status === "Under Review" && !("recruiterNotes" in r.data.application));
  r = await call("GET", "/api/applications", { token: candA.token });
  check("candidate list never contains recruiterNotes", r.status === 200 && r.data.applications.every((x) => !("recruiterNotes" in x)));
  check("candidate cannot PATCH recruiterNotes -> 403", (await call("PATCH", `/api/applications/${appA}`, { token: candA.token, body: { recruiterNotes: "hack" } })).status === 403);
  check("recruiter B cannot add a note to A's application -> 403", (await call("PATCH", `/api/applications/${appA}`, { token: recB.token, body: { recruiterNotes: "hack" } })).status === 403);
  check("invalid status -> 400 with field error", (await call("PATCH", `/api/applications/${appA}`, { token: recA.token, body: { status: "Maybe" } })).data.errors?.status === "Invalid status");
  check("empty PATCH -> 400", (await call("PATCH", `/api/applications/${appA}`, { token: recA.token, body: {} })).status === 400);
  r = await call("POST", "/api/jobs", { token: recA.token, body: { title: "No description job", company: companyId, location: "Pune" } });
  check("job without description -> 400 with field error", r.status === 400 && r.data.errors && r.data.errors.description, JSON.stringify(r.data));
  r = await call("POST", "/api/jobs", { token: recA.token, body: { title: "Bad numbers", company: companyId, location: "Pune", description: "Valid description text", salaryMin: "abc" } });
  check("non-numeric salary -> 400", r.status === 400);
  check("anonymous cannot read it -> 401", (await call("GET", `/api/applications/${appA}`)).status === 401);
  check("Candidate A can read own application", (await call("GET", `/api/applications/${appA}`, { token: candA.token })).status === 200);
  check("job owner Recruiter A can read it", (await call("GET", `/api/applications/${appA}`, { token: recA.token })).status === 200);
  check("Recruiter B (not the owner) cannot read it -> 403", (await call("GET", `/api/applications/${appA}`, { token: recB.token })).status === 403);
  check("admin can read it", (await call("GET", `/api/applications/${appA}`, { token: admin })).status === 200);
  check("invalid application id -> 400", (await call("GET", "/api/applications/abc123", { token: candA.token })).status === 400);
  check("unknown application id -> 404", (await call("GET", "/api/applications/000000000000000000000000", { token: candA.token })).status === 404);
  check("application status is unchanged", (await call("GET", `/api/applications/${appA}`, { token: candA.token })).data.application.status === "Applied");

  console.log("Day 18: logout invalidates the token");
  const lo = await mk("logout-user", "candidate");
  check("before logout the token works", (await call("GET", "/api/auth/profile", { token: lo.token })).status === 200);
  check("logout without a token -> 401", (await call("POST", "/api/auth/logout")).status === 401);
  check("logout succeeds", (await call("POST", "/api/auth/logout", { token: lo.token })).status === 200);
  r = await call("GET", "/api/auth/profile", { token: lo.token });
  check("the old token is rejected after logout -> 401 TOKEN_REVOKED", r.status === 401 && r.data.code === "TOKEN_REVOKED");
  check("protected write also fails with the old token", (await call("POST", "/api/applications", { token: lo.token, body: { jobId: aJob } })).status === 401);
  check("protected calls with no token fail -> 401", (await call("GET", "/api/auth/profile")).status === 401);
  const again = await call("POST", "/api/auth/login", { body: { email: lo.email, password: "Passw0rd!" } });
  check("logging in again gives a working new token", again.status === 200 && (await call("GET", "/api/auth/profile", { token: again.data.token })).status === 200);
  check("the old token still fails after the new login", (await call("GET", "/api/auth/profile", { token: lo.token })).status === 401);

  console.log("Day 18: expired authentication (dev test scenario)");
  r = await call("POST", "/api/dev/expired-token", { token: candA.token });
  check("dev endpoint returns an expired token", r.status === 200 && r.data.token);
  const expiredTok = r.data.token;
  r = await call("GET", "/api/auth/profile", { token: expiredTok });
  check("expired token -> 401 TOKEN_EXPIRED", r.status === 401 && r.data.code === "TOKEN_EXPIRED");
  r = await call("GET", "/api/applications", { token: expiredTok });
  check("expired token on another protected route -> 401", r.status === 401);
  check("dev endpoint itself requires a login", (await call("POST", "/api/dev/expired-token")).status === 401);

  console.log("Security headers and CORS");
  const h = await fetch(BASE + "/api/status", { headers: { Origin: "http://localhost:3000" } });
  check("Helmet header present", h.headers.get("x-content-type-options") === "nosniff");
  check("x-powered-by removed", !h.headers.get("x-powered-by"));
  check("CORS allows configured client origin", h.headers.get("access-control-allow-origin") === "http://localhost:3000");
  const h2 = await fetch(BASE + "/api/status", { headers: { Origin: "http://evil.example" } });
  check("CORS does not allow other origins", h2.headers.get("access-control-allow-origin") !== "http://evil.example");

  console.log("Login rate limiting (run last)");
  let limited = 0;
  for (let i = 0; i < 15; i++) {
    const x = await call("POST", "/api/auth/login", { body: { email: "ratelimit@example.com", password: "WrongPass1" } });
    if (x.status === 429) limited++;
  }
  check("repeated failed logins eventually return 429", limited > 0);

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
