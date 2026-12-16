const User = require("../models/User");
const authService = require("../services/authService");
const { AppError } = require("../middleware/errorMiddleware");

// GET /api/admin/users?role=&isActive=&search=
exports.listUsers = async (req, res, next) => {
  try {
    const filter = {};
    if (typeof req.query.role === "string" && User.ROLES.includes(req.query.role)) filter.role = req.query.role;
    if (req.query.isActive === "true" || req.query.isActive === "false") filter.isActive = req.query.isActive === "true";
    if (typeof req.query.search === "string" && req.query.search.trim()) {
      const s = req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [{ name: new RegExp(s, "i") }, { email: new RegExp(s, "i") }];
    }
    const users = await User.find(filter).sort({ createdAt: -1 });
    res.json({ success: true, count: users.length, users: users.map((u) => u.toSafeObject()) });
  } catch (err) {
    next(err);
  }
};

// POST /api/admin/users  (the "Controlled" registration for recruiter/admin accounts)
exports.createUser = async (req, res, next) => {
  try {
    const { name, email, password, role } = req.body || {};
    if (!User.ROLES.includes(role)) throw new AppError("Role must be candidate, recruiter or admin", 400, "VALIDATION_ERROR", { role: "Invalid role" });
    const user = await authService.registerUser({ name, email, password }, role);
    res.status(201).json({ success: true, user: user.toSafeObject() });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/admin/users/:id  (change role or isActive only)
exports.updateUser = async (req, res, next) => {
  try {
    const update = {};
    if (req.body.role !== undefined) {
      if (!User.ROLES.includes(req.body.role)) throw new AppError("Invalid role", 400, "VALIDATION_ERROR", { role: "Invalid role" });
      update.role = req.body.role;
    }
    if (req.body.isActive !== undefined) {
      if (typeof req.body.isActive !== "boolean") throw new AppError("isActive must be true or false", 400, "VALIDATION_ERROR", { isActive: "Must be boolean" });
      update.isActive = req.body.isActive;
    }
    if (!Object.keys(update).length) throw new AppError("Nothing to update. Send role and/or isActive.", 400, "VALIDATION_ERROR");

    // An admin must not lock themselves out.
    if (req.params.id === req.user.userId && (update.isActive === false || (update.role && update.role !== "admin")))
      throw new AppError("You cannot deactivate or demote your own account.", 400, "SELF_MODIFICATION");

    const user = await User.findById(req.params.id);
    if (!user) throw new AppError("User not found", 404, "NOT_FOUND");
    user.set(update);
    await user.save();
    res.json({ success: true, user: user.toSafeObject() });
  } catch (err) {
    next(err);
  }
};
