
const multer = require("multer");

const upload = multer({
  storage: multer.memoryStorage(),

  limits: {
    fileSize: 5 * 1024 * 1024,
  },

  fileFilter: (req, file, cb) => {
    const allowedMimeTypes = [
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.ms-excel",
    ];

    const isExcel = file.originalname
      .toLowerCase()
      .endsWith(".xlsx");

    if (!isExcel || !allowedMimeTypes.includes(file.mimetype)) {
      return cb(new Error("Only .xlsx Excel files are allowed"));
    }

    cb(null, true);
  },
});

module.exports = upload;
