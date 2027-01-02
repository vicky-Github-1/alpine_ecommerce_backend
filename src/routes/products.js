const express = require("express");
const { authenticate, requireRole } = require("../middleware/auth");
const uploadProductImages = require("../middleware/productImageUpload");
const productController = require("../controllers/productController");
// Import and export products
const upload = require("../utils/productUpload");
const productImportExportController = require("../controllers/productImportExport");

const router = express.Router();

// Import all products
router.post(
  "/import",
  authenticate,
  requireRole("admin"),
  upload.single("file"),
  productImportExportController.importProducts,
);

// Export all products
router.get(
  "/export",
  authenticate,
  requireRole("admin"),
  productImportExportController.exportProducts,
);

router.get(
  "/admin",
  authenticate,
  requireRole("admin"),
  productController.listAdmin,
);
router.get(
  "/admin/categories",
  authenticate,
  requireRole("admin"),
  productController.listAdminCategories,
);
router.patch(
  "/categories/:category",
  authenticate,
  requireRole("admin"),
  productController.renameCategory,
);

router.get("/", productController.list);
router.get("/:id", productController.getById);
router.post(
  "/",
  authenticate,
  requireRole("admin"),
  uploadProductImages,
  productController.create,
);
router.patch(
  "/:id",
  authenticate,
  requireRole("admin"),
  uploadProductImages,
  productController.update,
);
router.delete(
  "/:id",
  authenticate,
  requireRole("admin"),
  productController.remove,
);



module.exports = router;
