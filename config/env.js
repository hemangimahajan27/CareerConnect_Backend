// Validates configuration before the server starts. Pure function so it can be unit-tested.
const PLACEHOLDER = /change-me|dev-only|your[-_ ]secret|example|replace/i;

function validateEnv(env = process.env) {
  const problems = [];
  const prod = env.NODE_ENV === "production";

  if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) problems.push("JWT_SECRET must be set and at least 32 characters long.");
  if (!env.MONGODB_URI) problems.push("MONGODB_URI is not set.");

  if (prod) {
    if (env.JWT_SECRET && PLACEHOLDER.test(env.JWT_SECRET)) problems.push("JWT_SECRET looks like a placeholder/development value. Generate a new random one for production.");
    if (env.MONGODB_URI && /127\.0\.0\.1|localhost/.test(env.MONGODB_URI)) problems.push("MONGODB_URI points to localhost. Use the production database (for example MongoDB Atlas).");
    const origins = (env.CLIENT_URL || "").split(",").map((s) => s.trim()).filter(Boolean);
    if (!origins.length) problems.push("CLIENT_URL must be set to the deployed frontend URL.");
    origins.forEach((o) => {
      if (!/^https:\/\//.test(o)) problems.push(`CLIENT_URL entry "${o}" must use https:// in production.`);
      if (/localhost|127\.0\.0\.1/.test(o)) problems.push(`CLIENT_URL entry "${o}" must not be localhost in production.`);
      if (o === "*") problems.push("CLIENT_URL must not be a wildcard.");
    });
    if (env.ENABLE_DEV_TOOLS === "true") problems.push("ENABLE_DEV_TOOLS must not be true in production.");
  }
  return problems;
}

module.exports = { validateEnv };
