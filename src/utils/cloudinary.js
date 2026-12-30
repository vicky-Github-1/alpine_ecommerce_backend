const cloudinary = require('cloudinary').v2;
const { httpError } = require('./validation');

function configureCloudinary() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) {
    throw httpError(503, 'Product image uploads are not configured on the server');
  }

  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });
}

function uploadBuffer(buffer) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: 'alpine/products',
        resource_type: 'image',
        allowed_formats: ['avif', 'jpg', 'jpeg', 'png', 'webp'],
        transformation: [{ quality: 'auto', fetch_format: 'auto' }],
      },
      (error, result) => {
        if (error) {
          reject(error);
          return;
        }
        if (!result || !result.secure_url) {
          reject(new Error('Cloudinary did not return a secure image URL'));
          return;
        }
        resolve(result.secure_url);
      },
    );
    stream.end(buffer);
  });
}

async function uploadProductImages(files = []) {
  if (files.length === 0) return [];
  configureCloudinary();

  const uploadedImages = [];
  try {
    for (const file of files) {
      uploadedImages.push(await uploadBuffer(file.buffer));
    }
    return uploadedImages;
  } catch (error) {
    console.error('Cloudinary product image upload failed.', error.message);
    throw httpError(502, 'Could not upload product images to Cloudinary');
  }
}

module.exports = { uploadProductImages };
