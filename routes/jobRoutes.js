const router = require("express").Router();
const c = require("../controllers/jobController");
const { protect } = require("../middleware/authMiddleware");
const authorize = require("../middleware/authorize");

router.get("/", c.getJobs);
router.get("/locations", c.getLocations); // before "/:id"
router.get("/mine", protect, authorize("recruiter", "admin"), c.getMyJobs); // before "/:id"
router.get("/mine/:id", protect, authorize("recruiter", "admin"), c.getManagedJob);
router.get("/:id", c.getJob);
router.post("/", protect, authorize("recruiter", "admin"), c.createJob);
router.patch("/:id", protect, authorize("recruiter", "admin"), c.updateJob);
router.delete("/:id", protect, authorize("recruiter", "admin"), c.deleteJob);

module.exports = router;
