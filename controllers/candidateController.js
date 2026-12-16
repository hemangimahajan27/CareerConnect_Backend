const Candidate = require("../models/Candidate");
const Application = require("../models/Application");
const Job = require("../models/Job");
const User = require("../models/User");
const { AppError } = require("../middleware/errorMiddleware");
const { escapeRegex, paging, sorting, pagination } = require("../utils/query");

const FIELDS = ["name", "email", "phone", "position", "experience", "location", "status"];
const toSkills = (v) => (Array.isArray(v) ? v.map(String) : String(v).split(",").map((x) => x.trim()).filter(Boolean));
function pickFields(body, allowed) {
  const data = {};
  for (const k of allowed) if (body && body[k] !== undefined) data[k] = body[k];
  if (body && body.skills !== undefined) data.skills = toSkills(body.skills);
  return data;
}

// Ownership rule: admin manages everyone. A recruiter manages candidates they added themselves
// and candidates who applied to one of their jobs. Everyone else is read-only.
async function managedEmails(user) {
  if (user.role !== "recruiter") return null;
  const jobIds = await Job.find({ recruiterId: user.userId }).distinct("_id");
  return new Set(await Application.find({ jobId: { $in: jobIds } }).distinct("email"));
}
const canManage = (c, user, emails) =>
  user.role === "admin" || (user.role === "recruiter" && ((c.createdBy && c.createdBy.toString() === user.userId) || (emails && emails.has(c.email))));
const withFlag = (c, user, emails) => ({ ...c.toObject(), canManage: canManage(c, user, emails) });

async function loadManageable(req) {
  const c = await Candidate.findById(req.params.id);
  if (!c) throw new AppError("Candidate not found", 404, "NOT_FOUND");
  if (!canManage(c, req.user, await managedEmails(req.user)))
    throw new AppError("You can only modify candidates you added or who applied to your jobs.", 403, "NOT_OWNER");
  return c;
}

// GET /api/candidates?search=&status=&location=&experienceMin=&experienceMax=&sort=&page=&limit=
exports.getCandidates = async (req, res, next) => {
  try {
    const filter = {};
    const { search, status, location, experienceMin: expMin, experienceMax: expMax } = req.query;
    if (typeof status === "string" && status) filter.status = status;
    if (typeof location === "string" && location.trim()) filter.location = new RegExp(escapeRegex(location.trim()), "i");
    if (typeof search === "string" && search.trim()) {
      const re = new RegExp(escapeRegex(search.trim()), "i");
      filter.$or = [{ name: re }, { email: re }, { position: re }, { location: re }, { skills: re }];
    }
    for (const [key, op, v] of [["experienceMin", "$gte", expMin], ["experienceMax", "$lte", expMax]]) {
      if (typeof v === "string" && v !== "") {
        if (Number.isNaN(Number(v))) throw new AppError(`${key} must be a number`, 400, "VALIDATION_ERROR", { [key]: "Must be a number" });
        filter.experience = { ...(filter.experience || {}), [op]: Number(v) };
      }
    }
    const { page, limit, skip } = paging(req.query);
    const sort = sorting(req.query.sort, ["createdAt", "name", "experience", "status", "location"]);
    const [total, found, emails] = await Promise.all([
      Candidate.countDocuments(filter),
      Candidate.find(filter).sort(sort).skip(skip).limit(limit),
      managedEmails(req.user),
    ]);
    res.json({ success: true, candidates: found.map((c) => withFlag(c, req.user, emails)), pagination: pagination(page, limit, total) });
  } catch (err) {
    next(err);
  }
};

// POST /api/candidates (staff). createdBy is taken from the token.
exports.createCandidate = async (req, res, next) => {
  try {
    const candidate = await Candidate.create({ ...pickFields(req.body, FIELDS), createdBy: req.user.userId });
    res.status(201).json({ success: true, message: "Candidate created", candidate: withFlag(candidate, req.user, null) });
  } catch (err) {
    next(err);
  }
};

exports.getCandidate = async (req, res, next) => {
  try {
    const candidate = await Candidate.findById(req.params.id);
    if (!candidate) throw new AppError("Candidate not found", 404, "NOT_FOUND");
    res.json({ success: true, candidate: withFlag(candidate, req.user, await managedEmails(req.user)) });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/candidates/:id (any whitelisted field, owner recruiter or admin)
exports.updateCandidate = async (req, res, next) => {
  try {
    const candidate = await loadManageable(req);
    const data = pickFields(req.body, FIELDS);
    if (!Object.keys(data).length) throw new AppError("Nothing to update", 400, "VALIDATION_ERROR");
    if (data.email !== undefined) {
      // Explicit check: a clear 409 on every MongoDB-compatible server (the unique index is still the final guard).
      const email = String(data.email).trim().toLowerCase();
      if (await Candidate.exists({ email, _id: { $ne: candidate._id } })) throw new AppError("email already exists", 409, "DUPLICATE", { email: "email already exists" });
    }
    candidate.set(data);
    await candidate.save(); // runs validators and updates updatedAt
    res.json({ success: true, candidate: withFlag(candidate, req.user, await managedEmails(req.user)) });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/candidates/:id (owner recruiter or admin)
exports.deleteCandidate = async (req, res, next) => {
  try {
    const candidate = await loadManageable(req);
    await candidate.deleteOne();
    res.json({ success: true, message: "Candidate deleted" });
  } catch (err) {
    next(err);
  }
};

// GET /api/candidates/me and PATCH /api/candidates/me (candidate role: own profile only)
async function findOwn(userId) {
  const user = await User.findById(userId);
  const candidate = await Candidate.findOne({ $or: [{ userId }, { email: user.email }] });
  return { user, candidate };
}
exports.getMine = async (req, res, next) => {
  try {
    const { candidate } = await findOwn(req.user.userId);
    if (!candidate) throw new AppError("You have not created your candidate profile yet.", 404, "NOT_FOUND");
    res.json({ success: true, candidate });
  } catch (err) {
    next(err);
  }
};
exports.updateMine = async (req, res, next) => {
  try {
    const { user, candidate: existing } = await findOwn(req.user.userId);
    const data = pickFields(req.body, ["phone", "position", "experience", "location"]); // no status, no email change
    if (req.body && req.body.skills !== undefined) data.skills = toSkills(req.body.skills);
    let candidate = existing;
    if (candidate) { candidate.set({ ...data, userId: user._id }); await candidate.save(); }
    else candidate = await Candidate.create({ ...data, name: user.name, email: user.email, userId: user._id });
    res.status(existing ? 200 : 201).json({ success: true, candidate });
  } catch (err) {
    next(err);
  }
};
