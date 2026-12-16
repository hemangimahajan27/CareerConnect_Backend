const router = require("express").Router();
const c = require("../controllers/adminController");
const { protect } = require("../middleware/authMiddleware");
const authorize = require("../middleware/authorize");

router.use(protect, authorize("admin"));
router.get("/users", c.listUsers);
router.post("/users", c.createUser);
router.patch("/users/:id", c.updateUser);

module.exports = router;
