const router = require("express").Router();
const c = require("../controllers/companyController");
const { protect } = require("../middleware/authMiddleware");
const authorize = require("../middleware/authorize");

router.get("/", c.getCompanies);
router.get("/:id", c.getCompany);
router.post("/", protect, authorize("recruiter", "admin"), c.createCompany); // recruiters: "controlled" (create only)
router.patch("/:id", protect, authorize("admin"), c.updateCompany);
router.delete("/:id", protect, authorize("admin"), c.deleteCompany);

module.exports = router;
