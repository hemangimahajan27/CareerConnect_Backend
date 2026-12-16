const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { AppError } = require("../middleware/errorMiddleware");

const SALT_ROUNDS = 12;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Compared against when the email does not exist, so response time doesn't reveal which emails are registered.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", SALT_ROUNDS);

const normalizeEmail = (email) => String(email || "").trim().toLowerCase();

function validateCredentials({ name, email, password }, { requireName }) {
  const errors = {};
  if (requireName && (!name || String(name).trim().length < 2)) errors.name = "Name is required (min 2 characters)";
  if (!email) errors.email = "Email is required";
  else if (!EMAIL_RE.test(normalizeEmail(email))) errors.email = "Email format is invalid";
  if (!password) errors.password = "Password is required";
  else if (requireName) {
    if (String(password).length < 8) errors.password = "Password must be at least 8 characters";
    else if (String(password).length > 72) errors.password = "Password must be at most 72 characters";
    else if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) errors.password = "Password must contain a letter and a number";
  }
  if (Object.keys(errors).length) throw new AppError("Validation failed", 400, "VALIDATION_ERROR", errors);
}

function signToken(user) {
  // Keep the payload minimal: identity + role. Never put the password or other personal data in a JWT.
  return jwt.sign({ userId: user._id.toString(), role: user.role, tv: user.tokenVersion || 0 }, process.env.JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: process.env.JWT_EXPIRES_IN || "1h",
  });
}

// role is only passed by trusted admin code, never by public registration.
async function registerUser({ name, email, password }, role = "candidate") {
  validateCredentials({ name, email, password }, { requireName: true });
  const normalized = normalizeEmail(email);

  if (await User.findOne({ email: normalized })) throw new AppError("Email is already registered", 409, "DUPLICATE", { email: "Email is already registered" });

  const hash = await bcrypt.hash(password, SALT_ROUNDS);
  const user = await User.create({ name: String(name).trim(), email: normalized, password: hash, role });
  return user;
}

async function loginUser({ email, password }) {
  validateCredentials({ email, password }, { requireName: false });
  const user = await User.findOne({ email: normalizeEmail(email) }).select("+password");

  const ok = await bcrypt.compare(String(password), user ? user.password : DUMMY_HASH);
  if (!user || !ok) throw new AppError("Invalid email or password", 401, "INVALID_CREDENTIALS");
  if (!user.isActive) throw new AppError("This account has been deactivated. Contact an administrator.", 403, "ACCOUNT_INACTIVE");

  return { user, token: signToken(user) };
}

// DEVELOPMENT ONLY (used by routes/devRoutes.js and scripts/make-token.js): a correctly signed token that is already expired.
function signExpiredToken(user) {
  const now = Math.floor(Date.now() / 1000);
  return jwt.sign({ userId: user._id.toString(), role: user.role, tv: user.tokenVersion || 0, iat: now - 3600, exp: now - 60 }, process.env.JWT_SECRET, { algorithm: "HS256" });
}

module.exports = { registerUser, loginUser, signToken, signExpiredToken, normalizeEmail };
