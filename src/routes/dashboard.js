const express = require("express");
const { authenticate, requireRole } = require("../middleware/auth");
const dashboardController = require("../controllers/dashboardController");

const router = express.Router();

router.get(
  "/admin",
  authenticate,
  requireRole("admin"),
  dashboardController.getAdminDashboard,
);

module.exports = router;
