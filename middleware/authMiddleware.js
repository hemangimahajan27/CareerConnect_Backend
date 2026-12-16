const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { AppError } = require("./errorMiddleware");

// protect: Authorization: Bearer <token>  ->  req.user = { userId, role }
const protect = async (req, res, next) => {
  try {
    const header = req.headers.authorization;
    if (!header) throw new AppError("Authentication required. No token provided.", 401, "NO_TOKEN");

    const [scheme, token] = header.split(" ");
    if (scheme !== "Bearer" || !token)
      throw new AppError("Authorization header must be: Bearer <token>", 401, "BAD_AUTH_HEADER");

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
    } catch (err) {
      if (err.name === "TokenExpiredError") throw new AppError("Token has expired. Please log in again.", 401, "TOKEN_EXPIRED");
      throw new AppError("Invalid token.", 401, "INVALID_TOKEN");
    }

    // Re-check the account so deactivated users lose access immediately
    // and role changes apply without waiting for the token to expire.
    const user = await User.findById(decoded.userId).select("role isActive tokenVersion");
    if (!user) throw new AppError("The account for this token no longer exists.", 401, "USER_NOT_FOUND");
    if ((decoded.tv || 0) !== (user.tokenVersion || 0)) throw new AppError("You have been signed out. Please log in again.", 401, "TOKEN_REVOKED");
    if (!user.isActive) throw new AppError("This account has been deactivated.", 403, "ACCOUNT_INACTIVE");

    req.user = { userId: user._id.toString(), role: user.role };
    next();
  } catch (err) {
    next(err);
  }
};

module.exports = { protect };
