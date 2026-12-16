// Development helper for the "expired / invalid authentication" exercise.
// Usage:  node scripts/make-token.js <email> [valid|expired|invalid|wrongsecret]
// Then in the browser console:  localStorage.setItem("cc_token", "<token>")  and reload / click something.
require("dotenv").config();
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const User = require("../models/User");
const { signToken, signExpiredToken } = require("../services/authService");

(async () => {
  const [email, kind = "expired"] = process.argv.slice(2);
  if (!email) { console.error("Usage: node scripts/make-token.js <email> [valid|expired|invalid|wrongsecret]"); process.exit(1); }
  await connectDB();
  const user = await User.findOne({ email: email.toLowerCase() });
  if (!user) { console.error("No user with that email"); process.exit(1); }
  const tokens = {
    valid: () => signToken(user),
    expired: () => signExpiredToken(user),
    invalid: () => "this.is.not-a-real-token",
    wrongsecret: () => jwt.sign({ userId: user.id, role: user.role }, "a-different-secret-a-different-secret-1234"),
  };
  if (!tokens[kind]) { console.error("Kind must be valid, expired, invalid or wrongsecret"); process.exit(1); }
  console.log(tokens[kind]());
  await mongoose.disconnect();
})();
