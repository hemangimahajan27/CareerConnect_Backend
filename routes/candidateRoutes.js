const router = require("express").Router();
const c = require("../controllers/candidateController");
const { protect } = require("../middleware/authMiddleware");
const authorize = require("../middleware/authorize");

router.use(protect);
router.get("/me", authorize("candidate"), c.getMine); // before "/:id"
router.patch("/me", authorize("candidate"), c.updateMine);
router.get("/", authorize("recruiter", "admin"), c.getCandidates);
router.post("/", authorize("recruiter", "admin"), c.createCandidate);
router.get("/:id", authorize("recruiter", "admin"), c.getCandidate);
router.patch("/:id", authorize("recruiter", "admin"), c.updateCandidate);
router.delete("/:id", authorize("recruiter", "admin"), c.deleteCandidate);

module.exports = router;
