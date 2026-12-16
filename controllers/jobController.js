const Job = require("../models/Job");
const Company = require("../models/Company");
const { AppError } = require("../middleware/errorMiddleware");
const { escapeRegex, paging, sorting, pagination } = require("../utils/query");

// Only these fields may come from the client. recruiterId is deliberately NOT here.
const ALLOWED = ["title", "company", "location", "employmentType", "salaryMin", "salaryMax", "experienceMin", "experienceMax", "skills", "description", "status"];
const pick = (body) => Object.fromEntries(ALLOWED.filter((k) => body && body[k] !== undefined).map((k) => [k, body[k]]));
const POPULATE = { path: "company", select: "name industry location" };

const canManage = (job, user) => user.role === "admin" || job.recruiterId.toString() === user.userId;

const num = (name, v) => {
  if (v === undefined || v === "") return undefined;
  const n = Number(v);
  if (Number.isNaN(n) || n < 0) throw new AppError(`${name} must be a non-negative number`, 400, "VALIDATION_ERROR", { [name]: "Must be a non-negative number" });
  return n;
};

// Builds the public job filter. Every value is validated and regex input is escaped.
//   search      title, skill or company name (case-insensitive, partial)
//   location    partial, case-insensitive
//   employmentType, skills=react,node (job must have ALL of them), experience=N (jobs asking for at most N years),
//   minSalary / maxSalary (the job's salary range must overlap the requested range)
async function buildPublicFilter(query) {
  const filter = { status: "open" };
  const { search, location, employmentType, skills } = query;
  if (typeof search === "string" && search.trim()) {
    const re = new RegExp(escapeRegex(search.trim()), "i");
    const companyIds = await Company.find({ name: re }).distinct("_id");
    filter.$or = [{ title: re }, { skills: re }, { company: { $in: companyIds } }];
  }
  if (typeof location === "string" && location.trim()) filter.location = new RegExp(escapeRegex(location.trim()), "i");
  if (typeof employmentType === "string" && employmentType) filter.employmentType = employmentType;
  if (typeof skills === "string" && skills.trim()) {
    const list = skills.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 10);
    if (list.length) filter.skills = { $all: list.map((x) => new RegExp(`^${escapeRegex(x)}$`, "i")) };
  }
  const experience = num("experience", query.experience);
  if (experience !== undefined) filter.experienceMin = { $lte: experience };
  const minSalary = num("minSalary", query.minSalary), maxSalary = num("maxSalary", query.maxSalary);
  if (minSalary !== undefined) filter.salaryMax = { $gte: minSalary };
  if (maxSalary !== undefined) filter.salaryMin = { $lte: maxSalary };
  return filter;
}

// GET /api/jobs?search=&location=&employmentType=&skills=&experience=&minSalary=&maxSalary=&page=&limit=   (public, open jobs only, paginated)
exports.getJobs = async (req, res, next) => {
  try {
    const filter = await buildPublicFilter(req.query);
    const { page, limit, skip } = paging(req.query, 12, 50);
    const [total, jobs] = await Promise.all([
      Job.countDocuments(filter),
      // lean(): plain objects, no Mongoose document overhead. _id in the sort keeps pages stable when createdAt ties.
      Job.find(filter).populate(POPULATE).select("-recruiterId -__v").sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
    ]);
    res.json({ success: true, count: jobs.length, jobs, pagination: pagination(page, limit, total) });
  } catch (err) {
    next(err);
  }
};

// GET /api/jobs/locations (public): distinct locations of open jobs, for the filter dropdown
exports.getLocations = async (req, res, next) => {
  try {
    const locations = (await Job.distinct("location", { status: "open" })).filter(Boolean).sort();
    res.json({ success: true, locations });
  } catch (err) {
    next(err);
  }
};

// GET /api/jobs/mine?search=&location=&employmentType=&status=&sort=&page=&limit=
// recruiter: own jobs (open and closed). admin: all jobs.
exports.getMyJobs = async (req, res, next) => {
  try {
    const filter = req.user.role === "admin" ? {} : { recruiterId: req.user.userId };
    const { search, location, employmentType, status } = req.query;
    if (typeof search === "string" && search.trim()) filter.title = new RegExp(escapeRegex(search.trim()), "i");
    if (typeof location === "string" && location.trim()) filter.location = new RegExp(escapeRegex(location.trim()), "i");
    if (typeof employmentType === "string" && employmentType) filter.employmentType = employmentType;
    if (status === "open" || status === "closed") filter.status = status;
    const { page, limit, skip } = paging(req.query);
    const sort = sorting(req.query.sort, ["createdAt", "title", "location", "salaryMax", "experienceMin"]);
    const [total, jobs] = await Promise.all([
      Job.countDocuments(filter),
      Job.find(filter).populate(POPULATE).sort(sort).skip(skip).limit(limit),
    ]);
    res.json({ success: true, count: jobs.length, jobs, pagination: pagination(page, limit, total) });
  } catch (err) {
    next(err);
  }
};

// GET /api/jobs/mine/:id (owner or admin; works for closed jobs too)
exports.getManagedJob = async (req, res, next) => {
  try {
    const job = await Job.findById(req.params.id).populate(POPULATE);
    if (!job) throw new AppError("Job not found", 404, "NOT_FOUND");
    if (!canManage(job, req.user)) throw new AppError("You can only view management details of jobs that you created.", 403, "NOT_OWNER");
    res.json({ success: true, job });
  } catch (err) {
    next(err);
  }
};

// GET /api/jobs/:id (public)
exports.getJob = async (req, res, next) => {
  try {
    const job = await Job.findOne({ _id: req.params.id, status: "open" }).populate(POPULATE).select("-recruiterId");
    if (!job) throw new AppError("Job not found", 404, "NOT_FOUND");
    res.json({ success: true, job });
  } catch (err) {
    next(err);
  }
};

// POST /api/jobs: protect -> authorize("recruiter","admin") -> createJob
exports.createJob = async (req, res, next) => {
  try {
    const data = pick(req.body);
    if (data.company && !(await Company.exists({ _id: data.company }))) throw new AppError("Company does not exist", 400, "VALIDATION_ERROR", { company: "Company does not exist" });
    const job = await Job.create({ ...data, recruiterId: req.user.userId }); // ownership from the token
    res.status(201).json({ success: true, job });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/jobs/:id (owner recruiter or admin)
exports.updateJob = async (req, res, next) => {
  try {
    const job = await Job.findById(req.params.id);
    if (!job) throw new AppError("Job not found", 404, "NOT_FOUND");
    if (!canManage(job, req.user)) throw new AppError("You can only modify jobs that you created.", 403, "NOT_OWNER");
    const data = pick(req.body);
    if (data.company && !(await Company.exists({ _id: data.company }))) throw new AppError("Company does not exist", 400, "VALIDATION_ERROR", { company: "Company does not exist" });
    job.set(data);
    await job.save(); // runs validators
    res.json({ success: true, job });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/jobs/:id (owner recruiter or admin)
exports.deleteJob = async (req, res, next) => {
  try {
    const Application = require("../models/Application");
    const job = await Job.findById(req.params.id);
    if (!job) throw new AppError("Job not found", 404, "NOT_FOUND");
    if (!canManage(job, req.user)) throw new AppError("You can only delete jobs that you created.", 403, "NOT_OWNER");
    await Application.deleteMany({ jobId: job._id });
    await job.deleteOne();
    res.json({ success: true, message: "Job deleted" });
  } catch (err) {
    next(err);
  }
};
