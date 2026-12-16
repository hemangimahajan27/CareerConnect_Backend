const { AppError } = require("./errorMiddleware");

// Reusable role check. Always used after protect.
// authorize("recruiter", "admin")
const authorize =
  (...allowedRoles) =>
  (req, res, next) => {
    if (!req.user) return next(new AppError("Authentication required.", 401, "NO_TOKEN"));
    if (!allowedRoles.includes(req.user.role))
      return next(new AppError(`Role '${req.user.role}' is not allowed to perform this action.`, 403, "FORBIDDEN"));
    next();
  };

module.exports = authorize;
