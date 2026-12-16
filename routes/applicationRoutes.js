const router = require("express").Router();
const c = require("../controllers/applicationController");
const { protect } = require("../middleware/authMiddleware");
const authorize = require("../middleware/authorize");

router.post("/", protect, authorize("candidate"), c.createApplication);
router.get("/", protect, authorize("candidate", "recruiter", "admin"), c.getApplications);
router.get("/:id", protect, authorize("candidate", "recruiter", "admin"), c.getApplication);
router.patch("/:id", protect, authorize("recruiter", "admin"), c.updateApplication);
router.patch("/:id/status", protect, authorize("recruiter", "admin"), c.updateStatus);
router.delete("/:id", protect, authorize("candidate", "admin"), c.deleteApplication);

module.exports = router;
