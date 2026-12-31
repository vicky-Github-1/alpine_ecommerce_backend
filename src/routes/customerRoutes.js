const express = require("express");
const { authenticate, requireRole } = require("../middleware/auth");
const customerController = require("../controllers/customerController");

const router = express.Router();

router.get(
  "/",
  authenticate,
  requireRole("admin"),
  customerController.getAllCustomers
);

module.exports = router;