const mongoose = require("mongoose");
const { AppError } = require("./errorMiddleware");

// If the database is not connected, answer immediately with a safe 503 instead of letting every query wait and fail.
module.exports = function requireDb(req, res, next) {
  if (mongoose.connection.readyState !== 1) {
    return next(new AppError("The service is temporarily unavailable. Please try again shortly.", 503, "DB_UNAVAILABLE", undefined, `database not connected (readyState=${mongoose.connection.readyState})`));
  }
  next();
};
