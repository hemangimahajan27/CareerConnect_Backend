// Builds the Express app. server.js starts it; tests can build it without opening a port or a database.
const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const compression = require("compression");
const mongoose = require("mongoose");
const sanitize = require("./middleware/sanitize");
const requestLogger = require("./middleware/requestLogger");
const requireDb = require("./middleware/requireDb");
const { apiLimiter } = require("./middleware/rateLimiters");
const { notFound, errorHandler } = require("./middleware/errorMiddleware");

function createApp() {
  const prod = process.env.NODE_ENV === "production";
  const app = express();
  app.disable("x-powered-by");

  // Behind a hosting proxy (Render, Railway, Heroku...) the real client IP and protocol arrive in X-Forwarded-* headers.
  // Without this, rate limiting sees ONE IP (the proxy) for everybody. Set TRUST_PROXY to the number of proxies in front.
  const hops = process.env.TRUST_PROXY !== undefined ? Number(process.env.TRUST_PROXY) : prod ? 1 : 0;
  if (hops) app.set("trust proxy", hops);

  app.use(requestLogger);
  const allowedOrigins = (process.env.CLIENT_URL || "http://localhost:3000").split(",").map((s) => s.trim());
  app.use(helmet());
  app.use(cors({ origin: allowedOrigins, methods: ["GET", "POST", "PATCH", "DELETE"], allowedHeaders: ["Content-Type", "Authorization"], exposedHeaders: ["X-Request-Id"] }));

  // Health endpoints are answered before the HTTPS redirect, rate limits and the database check.
  app.get("/api/status", (req, res) => res.json({ success: true, status: "ok", time: new Date().toISOString() })); // liveness: process is up
  app.get("/api/health", (req, res) => { // readiness: process is up AND the database is reachable
    const dbUp = mongoose.connection.readyState === 1;
    res.status(dbUp ? 200 : 503).json({
      success: dbUp, status: dbUp ? "ok" : "degraded", db: dbUp ? "connected" : "disconnected",
      uptimeSeconds: Math.round(process.uptime()), time: new Date().toISOString(),
    });
  });

  if (prod && process.env.FORCE_HTTPS !== "false") {
    app.use((req, res, next) => (req.secure ? next() : res.redirect(308, `https://${req.headers.host}${req.originalUrl}`)));
  }

  app.use(compression());
  app.use(express.json({ limit: "10kb" }));
  app.use(sanitize);
  app.use("/api", apiLimiter);

  if (!prod && process.env.ENABLE_DEV_TOOLS === "true") {
    console.warn("DEV TOOLS ENABLED: /api/dev/* routes are mounted. Do not use this in production.");
    app.use("/api/dev", require("./routes/devRoutes"));
  }
  // The database check guards real routes only, so an unknown URL is still a clean 404.
  app.use(["/api/auth", "/api/admin", "/api/companies", "/api/jobs", "/api/candidates", "/api/applications"], requireDb);
  app.use("/api/auth", require("./routes/authRoutes"));
  app.use("/api/admin", require("./routes/adminRoutes"));
  app.use("/api/companies", require("./routes/companyRoutes"));
  app.use("/api/jobs", require("./routes/jobRoutes"));
  app.use("/api/candidates", require("./routes/candidateRoutes"));
  app.use("/api/applications", require("./routes/applicationRoutes"));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = createApp;
