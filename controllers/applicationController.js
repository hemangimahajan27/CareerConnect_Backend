const Application = require("../models/Application");
const Candidate = require("../models/Candidate");
const Job = require("../models/Job");
const User = require("../models/User");
const { AppError } = require("../middleware/errorMiddleware");
const { paging, sorting, pagination } = require("../utils/query");

const hideNotesFrom = (role) => (role === "candidate" ? "-recruiterNotes" : "");
const POPULATE_JOB = { path: "jobId", select: "title location employmentType company recruiterId", populate: { path: "company", select: "name" } };

// POST /api/applications: protect -> authorize("candidate")
exports.createApplication = async (req, res, next) => {
  try {
    const { jobId, phone, experience, location, resumeFilename, coverLetter } = req.body || {};
    if (!jobId) throw new AppError("jobId is required", 400, "VALIDATION_ERROR", { jobId: "jobId is required" });

    const job = await Job.findById(jobId);
    if (!job) throw new AppError("Job not found", 404, "NOT_FOUND");
    if (job.status !== "open") throw new AppError("This job is closed and not accepting applications", 409, "JOB_CLOSED");

    const user = await User.findById(req.user.userId); // name and email come from the account, not the body
    const application = await Application.create({
      userId: user._id,
      jobId: job._id,
      name: user.name,
      email: user.email,
      phone,
      experience,
      location,
      resumeFilename,
      coverLetter,
    });

    // Keep the Candidates list (recruiter view) in sync, as in earlier days.
    await Candidate.findOneAndUpdate(
      { email: user.email },
      { $setOnInsert: { name: user.name, email: user.email, status: "Applied", userId: user._id }, $set: { phone: String(phone || ""), position: job.title, experience: Number(experience) || 0, location: location || "" } },
      { upsert: true }
    );

    res.status(201).json({ success: true, message: "Application submitted", application });
  } catch (err) {
    next(err);
  }
};

// GET /api/applications: candidate sees own, recruiter sees applications to their jobs, admin sees all
exports.getApplications = async (req, res, next) => {
  try {
    let filter = {};
    if (req.user.role === "candidate") filter = { userId: req.user.userId };
    else if (req.user.role === "recruiter") {
      const ids = await Job.find({ recruiterId: req.user.userId }).distinct("_id");
      filter = { jobId: { $in: ids } };
    }
    if (typeof req.query.status === "string" && req.query.status) filter.status = req.query.status;
    if (typeof req.query.jobId === "string" && req.query.jobId) {
      if (filter.jobId && filter.jobId.$in) filter.jobId = { $in: filter.jobId.$in.filter((id) => id.toString() === req.query.jobId) };
      else filter.jobId = req.query.jobId;
    }
    const { page, limit, skip } = paging(req.query, 10);
    const sort = sorting(req.query.sort, ["createdAt", "status", "name"]);
    const [total, applications] = await Promise.all([
      Application.countDocuments(filter),
      Application.find(filter).select(hideNotesFrom(req.user.role)).populate(POPULATE_JOB).sort(sort).skip(skip).limit(limit),
    ]);
    res.json({ success: true, count: applications.length, applications, pagination: pagination(page, limit, total) });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/applications/:id  { status?, recruiterNotes? }   (also served at /:id/status for older clients)
// Only the recruiter who owns the job, or an admin. Candidates can never change a decision or read the notes.
exports.updateApplication = async (req, res, next) => {
  try {
    const { status, recruiterNotes } = req.body || {};
    const errors = {};
    if (status === undefined && recruiterNotes === undefined) throw new AppError("Nothing to update. Send status and/or recruiterNotes.", 400, "VALIDATION_ERROR");
    if (status !== undefined && !Application.schema.path("status").enumValues.includes(status)) errors.status = "Invalid status";
    if (recruiterNotes !== undefined && (typeof recruiterNotes !== "string" || recruiterNotes.length > 2000)) errors.recruiterNotes = "Notes must be text of at most 2000 characters";
    if (Object.keys(errors).length) throw new AppError("Validation failed", 400, "VALIDATION_ERROR", errors);

    const application = await Application.findById(req.params.id);
    if (!application) throw new AppError("Application not found", 404, "NOT_FOUND");
    const job = await Job.findById(application.jobId);
    if (req.user.role !== "admin" && (!job || job.recruiterId.toString() !== req.user.userId))
      throw new AppError("You can only update applications for your own jobs.", 403, "NOT_OWNER");
    if (status !== undefined) application.status = status;
    if (recruiterNotes !== undefined) application.recruiterNotes = recruiterNotes;
    await application.save();
    if (status !== undefined) await Candidate.updateOne({ email: application.email }, { status });
    res.json({ success: true, application });
  } catch (err) {
    next(err);
  }
};
exports.updateStatus = exports.updateApplication;

// DELETE /api/applications/:id: a candidate withdraws their own application; admin can remove any.
exports.deleteApplication = async (req, res, next) => {
  try {
    const application = await Application.findById(req.params.id);
    if (!application) throw new AppError("Application not found", 404, "NOT_FOUND");
    if (req.user.role !== "admin" && application.userId.toString() !== req.user.userId)
      throw new AppError("You can only withdraw your own applications.", 403, "NOT_OWNER");
    await application.deleteOne();
    res.json({ success: true, message: "Application withdrawn" });
  } catch (err) {
    next(err);
  }
};

// GET /api/applications/:id
// A candidate can open only their own application. A recruiter can open applications to their own jobs. Admin can open any.
exports.getApplication = async (req, res, next) => {
  try {
    const application = await Application.findById(req.params.id).select(hideNotesFrom(req.user.role)).populate(POPULATE_JOB);
    if (!application) throw new AppError("Application not found", 404, "NOT_FOUND");
    const { role, userId } = req.user;
    const isOwner = application.userId.toString() === userId;
    const ownsJob = application.jobId && application.jobId.recruiterId && application.jobId.recruiterId.toString() === userId;
    const allowed = role === "admin" || (role === "candidate" && isOwner) || (role === "recruiter" && ownsJob);
    if (!allowed) throw new AppError("You are not allowed to view this application.", 403, "NOT_OWNER");
    res.json({ success: true, application });
  } catch (err) {
    next(err);
  }
};
