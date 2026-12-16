class AppError extends Error {
  // `internal` is a diagnostic note for the server log only. It is never sent to the client.
  constructor(message, statusCode = 500, code, details, internal) {
    super(message);
    this.internal = internal;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
  }
}

const notFound = (req, res, next) => next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404, "NOT_FOUND"));

const DB_ERROR_NAMES = ["MongoNetworkError", "MongoNetworkTimeoutError", "MongoServerSelectionError", "MongoTopologyClosedError", "MongoNotConnectedError", "MongooseServerSelectionError"];
const isDbUnavailable = (err) =>
  DB_ERROR_NAMES.includes(err.name) || /buffering timed out|before initial connection|topology (was )?(closed|destroyed)|ECONNREFUSED|connection .* closed/i.test(err.message || "");

// One JSON line with everything needed to diagnose the problem. Stack traces go to the log, never to the client.
function logError(err, req, status) {
  console.error(JSON.stringify({
    time: new Date().toISOString(), level: "error", reqId: req.id, method: req.method, path: (req.originalUrl || "").split("?")[0], status,
    ...(req.user && { userId: req.user.userId }), error: err.name, code: err.code, message: err.internal || err.message,
    ...(!err.isOperational && { stack: err.stack }),
  }));
}

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  let status = err.statusCode || 500;
  let message = err.message;
  let code = err.code;
  let details = err.details;

  if (err.name === "ValidationError" && err.errors) {
    status = 400;
    code = "VALIDATION_ERROR";
    message = "Validation failed";
    details = Object.fromEntries(Object.entries(err.errors).map(([k, v]) => [k, v.message]));
  } else if (err.name === "CastError") {
    status = 400;
    code = "INVALID_ID";
    message = `Invalid ${err.path}: ${err.value}`;
  } else if (err.code === 11000) {
    status = 409;
    code = "DUPLICATE";
    // Real MongoDB sends keyPattern/keyValue; some MongoDB-compatible servers only put the index name in the message.
    // As a last resort, use the collection name (each collection here has one unique field).
    const UNIQUE_FIELD = { users: "email", candidates: "email", companies: "name", applications: "userId" };
    const collection = (/collection:\s*\w+\.(\w+)/.exec(err.message || "") || [])[1];
    const field = Object.keys(err.keyPattern || err.keyValue || {})[0] || UNIQUE_FIELD[collection] || "value";
    message = field === "userId" || field === "jobId" ? "You have already applied to this job" : `${field} already exists`;
    details = { [field]: message };
  } else if (err.type === "entity.parse.failed") {
    status = 400;
    code = "INVALID_JSON";
    message = "Request body is not valid JSON";
  } else if (err.type === "entity.too.large") {
    status = 413;
    code = "BODY_TOO_LARGE";
    message = "Request body too large";
  } else if (!err.isOperational && isDbUnavailable(err)) {
    status = 503;
    code = "DB_UNAVAILABLE";
    message = "The service is temporarily unavailable. Please try again shortly.";
    details = undefined;
  } else if (!err.isOperational) {
    status = 500;
    message = "Internal server error";
    code = "SERVER_ERROR";
  }

  if (status >= 500) {
    logError(err, req, status);
    if (status === 503) res.setHeader("Retry-After", "5");
  }
  res.status(status).json({ success: false, message, ...(code && { code }), ...(details && { errors: details }), ...(req.id && { requestId: req.id }) });
};

module.exports = { AppError, notFound, errorHandler };
