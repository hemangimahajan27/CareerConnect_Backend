const rateLimit = require("express-rate-limit");

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: parseInt(process.env.LOGIN_RATE_LIMIT_MAX, 10) || 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true, // only failed attempts count toward the limit
  message: { success: false, code: "RATE_LIMITED", message: "Too many login attempts. Try again in 15 minutes." },
});

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, code: "RATE_LIMITED", message: "Too many requests. Slow down." },
});

// Account-creation spam protection. Lenient outside production so repeated test runs are not blocked.
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: parseInt(process.env.REGISTER_RATE_LIMIT_MAX, 10) || (process.env.NODE_ENV === "production" ? 20 : 1000),
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, code: "RATE_LIMITED", message: "Too many accounts created from this network. Try again later." },
});

module.exports = { loginLimiter, apiLimiter, registerLimiter };
