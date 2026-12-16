require("dotenv").config();
const mongoose = require("mongoose");
const { validateEnv } = require("./config/env");

// Fail fast on an unsafe configuration (weak secret, localhost database in production, http CLIENT_URL...).
const problems = validateEnv();
if (problems.length) {
  console.error("Refusing to start because of configuration problems:\n - " + problems.join("\n - "));
  process.exit(1);
}

const createApp = require("./app");
const connectDB = require("./config/db");
const app = createApp();
const PORT = process.env.PORT || 5000;
let server;

process.on("unhandledRejection", (reason) => console.error(JSON.stringify({ level: "error", event: "unhandledRejection", message: String(reason && reason.stack ? reason.stack : reason) })));
process.on("uncaughtException", (err) => {
  console.error(JSON.stringify({ level: "error", event: "uncaughtException", message: err.stack || String(err) }));
  process.exit(1); // state is unknown after an uncaught exception; let the platform restart the process
});

function shutdown(signal) {
  console.log(`${signal} received: shutting down`);
  const force = setTimeout(() => process.exit(1), 10000);
  force.unref();
  const done = () => mongoose.connection.close(false).finally(() => process.exit(0));
  server ? server.close(done) : done();
}
["SIGTERM", "SIGINT"].forEach((s) => process.on(s, () => shutdown(s)));

connectDB()
  .then(() => { server = app.listen(PORT, () => console.log(`CareerConnect API (${process.env.NODE_ENV || "development"}) running on port ${PORT}`)); })
  .catch((err) => {
    console.error("Failed to start:", err.message);
    process.exit(1);
  });

module.exports = app;
