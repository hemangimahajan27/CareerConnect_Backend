const crypto = require("crypto");

// Gives every request an id (returned in X-Request-Id and in error bodies) and logs one JSON line per request.
// Query strings are NOT logged because they can contain emails or search terms.
module.exports = function requestLogger(req, res, next) {
  const incoming = req.headers["x-request-id"];
  req.id = typeof incoming === "string" && /^[\w-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID();
  res.setHeader("X-Request-Id", req.id);
  const start = process.hrtime.bigint();
  res.on("finish", () => {
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    const path = req.originalUrl.split("?")[0];
    if (res.statusCode < 400 && path === "/api/health") return; // keep health-check noise out of the logs
    if (process.env.LOG_REQUESTS === "false") return;
    const level = res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info";
    console[level === "info" ? "log" : level](JSON.stringify({ time: new Date().toISOString(), level, reqId: req.id, method: req.method, path, status: res.statusCode, ms: Math.round(ms), ...(req.user && { userId: req.user.userId }) }));
  });
  next();
};
