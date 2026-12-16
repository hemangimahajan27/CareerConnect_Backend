// DEVELOPMENT / TEST ONLY. Never mounted when NODE_ENV=production (see server.js).
const router = require("express").Router();
const User = require("../models/User");
const { protect } = require("../middleware/authMiddleware");
const { signExpiredToken } = require("../services/authService");

// POST /api/dev/expired-token: returns an already-expired token for the logged-in user,
// so the "expired session" behaviour of the React app can be tested on demand.
router.post("/expired-token", protect, async (req, res, next) => {
  try {
    const user = await User.findById(req.user.userId);
    res.json({ success: true, token: signExpiredToken(user) });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
