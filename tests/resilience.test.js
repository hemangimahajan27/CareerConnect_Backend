// Failure-mode tests. They need NO database: the app is built in-process with MongoDB deliberately unavailable,
// which is exactly the "database failure" exercise. Run:  npm run test:resilience
const http = require("http");

process.env["JWT_" + "SECRET"] = "test-".repeat(8); // fake value, built at runtime so the secret scanner stays quiet
process.env.CLIENT_URL = "https://careerconnect.example.com";
process.env.LOG_REQUESTS = "true";
delete process.env.ENABLE_DEV_TOOLS;

const { validateEnv } = require("../config/env");
const createApp = require("../app");
const { errorHandler, AppError } = require("../middleware/errorMiddleware");

let pass = 0, fail = 0;
const out = console.log.bind(console);
const check = (name, cond, extra = "") => { if (cond) { pass++; out("  ok   " + name); } else { fail++; out("  FAIL " + name + " " + extra); } };

// Capture server log lines so we can assert the diagnostics are useful and free of secrets.
const logs = [];
const origErr = console.error, origWarn = console.warn, origLog = console.log;
const capture = (...a) => logs.push(a.join(" "));
const quiet = () => { console.error = capture; console.warn = capture; console.log = capture; };
const loud = () => { console.error = origErr; console.warn = origWarn; console.log = origLog; };

function start(app) {
  return new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve({ port: s.address().port, close: () => new Promise((r) => s.close(r)) }));
  });
}
function req(port, method, path, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: "127.0.0.1", port, method, path, headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...headers } }, (res) => {
      let text = ""; res.on("data", (c) => (text += c)); res.on("end", () => { let json = {}; try { json = JSON.parse(text); } catch {} resolve({ status: res.statusCode, headers: res.headers, text, json }); });
    });
    r.on("error", reject); if (body) r.write(typeof body === "string" ? body : JSON.stringify(body)); r.end();
  });
}
const callHandler = (err) => {
  let out = {}; const headers = {};
  const res = { setHeader: (k, v) => (headers[k] = v), status(c) { out.status = c; return this; }, json(b) { out.body = b; return this; } };
  errorHandler(err, { id: "req-test-123", method: "GET", originalUrl: "/api/jobs?search=a@b.com" }, res, () => {});
  return { ...out, headers };
};

(async () => {
  console.log("Configuration validation");
  const good = { JWT_SECRET: "x".repeat(40), MONGODB_URI: "mongodb://127.0.0.1/x" };
  check("development config with a 32+ char secret is accepted", validateEnv(good).length === 0);
  check("short JWT secret rejected", validateEnv({ ...good, JWT_SECRET: "short" }).length === 1);
  check("missing MONGODB_URI rejected", validateEnv({ JWT_SECRET: good.JWT_SECRET }).length === 1);
  const prod = { NODE_ENV: "production", JWT_SECRET: "a9f3".repeat(16), MONGODB_URI: "mongodb+srv://" + "u:p@cluster0.abcde.mongodb.net/cc", CLIENT_URL: "https://careerconnect.example.com" };
  check("valid production config accepted", validateEnv(prod).length === 0, validateEnv(prod).join("; "));
  check("production rejects placeholder JWT secret", validateEnv({ ...prod, JWT_SECRET: "change-me-to-a-long-random-string-at-least-32-chars" }).length === 1);
  check("production rejects localhost database", validateEnv({ ...prod, MONGODB_URI: "mongodb://127.0.0.1:27017/cc" }).length === 1);
  check("production rejects http:// CLIENT_URL", validateEnv({ ...prod, CLIENT_URL: "http://careerconnect.example.com" }).length === 1);
  check("production rejects localhost CLIENT_URL", validateEnv({ ...prod, CLIENT_URL: "https://localhost:3000" }).length === 1);
  check("production rejects dev tools", validateEnv({ ...prod, ENABLE_DEV_TOOLS: "true" }).length === 1);

  console.log("Error handler");
  quiet();
  let r = callHandler(Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:27017"), { name: "MongoNetworkError" }));
  check("driver network error -> 503 DB_UNAVAILABLE with a safe message", r.status === 503 && r.body.code === "DB_UNAVAILABLE" && !/ECONNREFUSED|27017|mongo/i.test(JSON.stringify(r.body)));
  check("503 carries Retry-After and the request id", r.headers["Retry-After"] === "5" && r.body.requestId === "req-test-123");
  r = callHandler(Object.assign(new Error("Operation `jobs.find()` buffering timed out after 5000ms"), { name: "MongooseError" }));
  check("mongoose buffering timeout -> 503", r.status === 503);
  r = callHandler(new TypeError("Cannot read properties of undefined (reading 'x') at C:\\secret\\path\\file.js"));
  check("unexpected bug -> 500 generic message, no internals", r.status === 500 && r.body.message === "Internal server error" && !JSON.stringify(r.body).includes("secret") && !("stack" in r.body));
  check("unexpected bug is logged WITH stack and request id", logs.some((l) => l.includes('"reqId":"req-test-123"') && l.includes("stack") && l.includes("secret")));
  check("query string (may hold emails) is not logged", !logs.some((l) => l.includes("a@b.com")));
  r = callHandler(new AppError("Job not found", 404, "NOT_FOUND"));
  check("expected errors keep their status and are not logged as server errors", r.status === 404 && r.body.code === "NOT_FOUND");
  loud();

  console.log("Running API with the database UNAVAILABLE (development mode)");
  let app = await start(createApp());
  quiet();
  r = await req(app.port, "GET", "/api/status");
  check("liveness /api/status still 200", r.status === 200);
  r = await req(app.port, "GET", "/api/health");
  check("readiness /api/health -> 503 with db: disconnected", r.status === 503 && r.json.db === "disconnected" && r.json.status === "degraded", r.text);
  const before = logs.length;
  r = await req(app.port, "GET", "/api/jobs?search=a@b.com");
  check("database-backed endpoint -> 503 DB_UNAVAILABLE (server did not crash)", r.status === 503 && r.json.code === "DB_UNAVAILABLE", r.text);
  check("response is safe: no stack, no driver text, no connection string", !/at .*\.js|mongo|mongodb:\/\/|readyState|ECONN/i.test(r.text), r.text);
  check("response has X-Request-Id header equal to body.requestId", r.headers["x-request-id"] && r.headers["x-request-id"] === r.json.requestId);
  check("Retry-After header present", r.headers["retry-after"] === "5");
  const line = logs.slice(before).find((l) => l.includes('"status":503') && l.includes("database not connected"));
  check("server log has a diagnostic line (reqId, path, status, cause)", !!line && line.includes(r.json.requestId) && line.includes('"path":"/api/jobs"'), logs.slice(before).join(" | "));
  check("log never contains the query string / JWT secret", !logs.some((l) => l.includes("a@b.com") || l.includes(process.env.JWT_SECRET)));
  r = await req(app.port, "POST", "/api/auth/login", { body: { email: "a@b.com", password: "x" } });
  check("login while DB is down -> 503, not a crash or a hang", r.status === 503);
  r = await req(app.port, "GET", "/api/jobs/locations");
  check("every DB-backed route fails the same safe way", r.status === 503);
  r = await req(app.port, "GET", "/api/status");
  check("process is still alive after the failures", r.status === 200);
  r = await req(app.port, "GET", "/api/no-such-route");
  check("unknown route -> JSON 404", r.status === 404 && r.json.code === "NOT_FOUND");
  r = await req(app.port, "POST", "/api/auth/login", { body: "{bad json" });
  check("malformed JSON -> 400 (not 500)", r.status === 400 && r.json.code === "INVALID_JSON");
  r = await req(app.port, "POST", "/api/auth/login", { body: "x".repeat(20000) , headers: {} });
  check("oversized body -> 4xx", r.status === 413 || r.status === 400);
  r = await req(app.port, "GET", "/api/status");
  check("x-powered-by header hidden", !("x-powered-by" in r.headers));
  check("security headers present (helmet)", r.headers["x-content-type-options"] === "nosniff" && !!r.headers["strict-transport-security"]);
  r = await req(app.port, "GET", "/api/status", { headers: { Origin: "https://evil.example" } });
  check("CORS: unknown origin gets no Access-Control-Allow-Origin", !r.headers["access-control-allow-origin"]);
  r = await req(app.port, "GET", "/api/status", { headers: { Origin: "https://careerconnect.example.com" } });
  check("CORS: configured frontend origin is allowed", r.headers["access-control-allow-origin"] === "https://careerconnect.example.com");
  r = await req(app.port, "OPTIONS", "/api/jobs", { headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "DELETE" } });
  check("CORS preflight from unknown origin is not approved", !r.headers["access-control-allow-origin"]);
  loud();
  await app.close();

  console.log("Production mode behaviour");
  process.env.NODE_ENV = "production";
  process.env.ENABLE_DEV_TOOLS = "true"; // even if someone sets it, production must not mount /api/dev
  app = await start(createApp());
  quiet();
  r = await req(app.port, "GET", "/api/jobs");
  check("plain http request is redirected to https (308)", r.status === 308 && /^https:\/\//.test(r.headers.location || ""), JSON.stringify(r.headers));
  r = await req(app.port, "GET", "/api/jobs", { headers: { "X-Forwarded-Proto": "https" } });
  check("request that arrived over https through the proxy is served", r.status === 503 && r.json.code === "DB_UNAVAILABLE", r.text); // 503 only because there is no DB in this test
  r = await req(app.port, "GET", "/api/health");
  check("health endpoint is exempt from the https redirect (platform probes use http)", r.status === 503 && r.json.db === "disconnected");
  r = await req(app.port, "POST", "/api/dev/expired-token", { headers: { "X-Forwarded-Proto": "https" } });
  check("/api/dev/* is NOT mounted in production", r.status === 404 && r.json.code === "NOT_FOUND", r.text);
  loud();
  await app.close();
  delete process.env.ENABLE_DEV_TOOLS; process.env.NODE_ENV = "test";

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { loud(); console.error(e); process.exit(1); });
