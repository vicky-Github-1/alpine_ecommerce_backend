const multer = require('multer');
const { httpError } = require('../utils/validation');

const MAX_IMAGE_FILES = 8;
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const allowedMimeTypes = new Set([
  'image/avif',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const productImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_SIZE,
    files: MAX_IMAGE_FILES,
    fields: 20,
    fieldSize: 64 * 1024,
  },
  fileFilter: (req, file, callback) => {
    if (!allowedMimeTypes.has(file.mimetype)) {
      callback(httpError(400, 'Product images must be JPG, PNG, WEBP, or AVIF files'));
      return;
    }
    callback(null, true);
  },
});

function parseUploadError(error) {
  if (!(error instanceof multer.MulterError)) return error;
  if (error.code === 'LIMIT_FILE_SIZE') {
    return httpError(413, 'Each product image must be 5 MB or smaller');
  }
  if (error.code === 'LIMIT_UNEXPECTED_FILE' || error.code === 'LIMIT_FILE_COUNT') {
    return httpError(400, `Upload up to ${MAX_IMAGE_FILES} files using the "images" field`);
  }
  return httpError(400, 'Invalid product image upload');
}

function uploadProductImages(req, res, next) {
  productImageUpload.array('images', MAX_IMAGE_FILES)(req, res, (error) => {
    if (error) return next(parseUploadError(error));
    next();
  });
}

module.exports = uploadProductImages;
