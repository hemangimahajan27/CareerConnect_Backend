const Company = require("../models/Company");
const Job = require("../models/Job");
const { AppError } = require("../middleware/errorMiddleware");
const { escapeRegex, paging, sorting, pagination } = require("../utils/query");

const pick = (b = {}) => Object.fromEntries(["name", "industry", "location", "website"].filter((k) => b[k] !== undefined).map((k) => [k, b[k]]));

// GET /api/companies?search=&sort=&page=&limit=  (public; limit defaults to 100 so dropdowns get everything)
exports.getCompanies = async (req, res, next) => {
  try {
    const filter = {};
    if (typeof req.query.search === "string" && req.query.search.trim()) {
      const re = new RegExp(escapeRegex(req.query.search.trim()), "i");
      filter.$or = [{ name: re }, { industry: re }, { location: re }];
    }
    const { page, limit, skip } = paging(req.query, 100, 100);
    const sort = sorting(req.query.sort, ["name", "industry", "location", "createdAt"], { name: 1 });
    const [total, companies] = await Promise.all([Company.countDocuments(filter), Company.find(filter).sort(sort).skip(skip).limit(limit)]);
    res.json({ success: true, companies, pagination: pagination(page, limit, total) });
  } catch (err) {
    next(err);
  }
};

exports.getCompany = async (req, res, next) => {
  try {
    const company = await Company.findById(req.params.id);
    if (!company) throw new AppError("Company not found", 404, "NOT_FOUND");
    const jobCount = await Job.countDocuments({ company: company._id });
    res.json({ success: true, company: { ...company.toObject(), jobCount } });
  } catch (err) {
    next(err);
  }
};

exports.createCompany = async (req, res, next) => {
  try {
    res.status(201).json({ success: true, company: await Company.create(pick(req.body)) });
  } catch (err) {
    next(err);
  }
};

exports.updateCompany = async (req, res, next) => {
  try {
    const company = await Company.findById(req.params.id);
    if (!company) throw new AppError("Company not found", 404, "NOT_FOUND");
    const data = pick(req.body);
    if (data.name !== undefined && (await Company.exists({ name: String(data.name).trim(), _id: { $ne: company._id } })))
      throw new AppError("name already exists", 409, "DUPLICATE", { name: "name already exists" });
    company.set(data);
    await company.save();
    res.json({ success: true, company });
  } catch (err) {
    next(err);
  }
};

exports.deleteCompany = async (req, res, next) => {
  try {
    const company = await Company.findById(req.params.id);
    if (!company) throw new AppError("Company not found", 404, "NOT_FOUND");
    if (await Job.exists({ company: company._id })) throw new AppError("This company still has jobs. Delete or reassign them first.", 409, "HAS_JOBS");
    await company.deleteOne();
    res.json({ success: true, message: "Company deleted" });
  } catch (err) {
    next(err);
  }
};
