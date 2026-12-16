const authService = require("../services/authService");
const User = require("../models/User");
const { AppError } = require("../middleware/errorMiddleware");

// POST /api/auth/register  (public: role is ALWAYS candidate, any "role" sent by the client is ignored)
exports.register = async (req, res, next) => {
  try {
    const { name, email, password } = req.body || {};
    const user = await authService.registerUser({ name, email, password }, "candidate");
    res.status(201).json({ success: true, message: "Registration successful", user: user.toSafeObject() });
  } catch (err) {
    next(err);
  }
};

// POST /api/auth/login
exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    const { user, token } = await authService.loginUser({ email, password });
    res.json({ success: true, message: "Login successful", token, user: user.toSafeObject() });
  } catch (err) {
    next(err);
  }
};

// GET /api/auth/profile  (protected)
exports.profile = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.userId);
    if (!user) throw new AppError("User not found", 404, "USER_NOT_FOUND");
    res.json({ success: true, user: user.toSafeObject() });
  } catch (err) {
    next(err);
  }
};

// POST /api/auth/logout (protected). Bumps tokenVersion, so every token issued before now stops working
// (this signs the account out on all devices). The client also deletes its copy of the token.
exports.logout = async (req, res, next) => {
  try {
    await User.updateOne({ _id: req.user.userId }, { $inc: { tokenVersion: 1 } });
    res.json({ success: true, message: "Logged out" });
  } catch (err) {
    next(err);
  }
};
