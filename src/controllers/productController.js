const Product = require('../models/Product');
const Cart = require('../models/Cart');
const {
  httpError,
  mongoObjectId,
  validateProductInput,
  validateProductUpdate,
} = require('../utils/validation');
const { uploadProductImages } = require('../utils/cloudinary');

const PRODUCT_IMAGE_PLACEHOLDER = '/images/product-placeholder.svg';
const ARRAY_FIELDS = ['images', 'specifications', 'faqs'];
const NUMBER_FIELDS = ['price', 'originalPrice', 'rating', 'reviews'];
const PRODUCT_FIELDS = [
  '_id', 'name', 'category', 'price', 'originalPrice', 'rating', 'reviews',
  'badge', 'description', 'images', 'inStock', 'specifications', 'faqs',
];

function parseProductBody(body) {
  const parsed = { ...body };
  for (const field of NUMBER_FIELDS) {
    if (typeof parsed[field] === 'string') {
      parsed[field] = parsed[field].trim() === '' ? Number.NaN : Number(parsed[field]);
    }
  }
  if (typeof parsed.inStock === 'string') {
    if (parsed.inStock !== 'true' && parsed.inStock !== 'false') {
      throw httpError(400, 'inStock must be true or false');
    }
    parsed.inStock = parsed.inStock === 'true';
  }
  for (const field of ARRAY_FIELDS) {
    if (typeof parsed[field] === 'string') {
      try {
        parsed[field] = JSON.parse(parsed[field]);
      } catch {
        throw httpError(400, `${field} must be a valid JSON array`);
      }
    }
  }
  return parsed;
}

function serializeProduct(product) {
  const source = typeof product.toObject === 'function' ? product.toObject() : product;
  return Object.fromEntries(PRODUCT_FIELDS.map((field) => [
    field,
    field === '_id' ? source._id.toString() : source[field] === undefined ? null : source[field],
  ]));
}

exports.list = async (req, res) => {
  const products = await Product.find().sort({ _id: 1 }).lean();
  res.json({ products: products.map(serializeProduct) });
};

exports.getById = async (req, res) => {
  const product = await Product.findById(mongoObjectId(req.params.id)).lean();
  if (!product) {
    throw httpError(404, 'Product not found');
  }
  res.json({ product: serializeProduct(product) });
};

exports.create = async (req, res) => {
  const body = parseProductBody(req.body);
  if (req.files && req.files.length > 0) body.images = [];
  const input = validateProductInput({
    ...body,
    images: body.images ?? [PRODUCT_IMAGE_PLACEHOLDER],
  });
  if (req.files && req.files.length > 0) {
    input.images = await uploadProductImages(req.files);
  }
  const product = await Product.create(input);
  res.status(201).json({ product: serializeProduct(product) });
};

exports.update = async (req, res) => {
  const id = mongoObjectId(req.params.id);
  const product = await Product.findById(id);
  if (!product) {
    throw httpError(404, 'Product not found');
  }

  const body = parseProductBody(req.body);
  const includesUploadedImages = Boolean(req.files && req.files.length > 0);
  if (includesUploadedImages) body.images = [];
  const input = validateProductUpdate(body, product.toObject());
  if (includesUploadedImages) {
    input.images = await uploadProductImages(req.files);
  }
  product.set(input);
  await product.save();
  res.json({ product: serializeProduct(product) });
};

exports.remove = async (req, res) => {
  const id = mongoObjectId(req.params.id);
  const product = await Product.findByIdAndDelete(id);
  if (!product) {
    throw httpError(404, 'Product not found');
  }
  await Cart.updateMany({}, { $pull: { items: { product: product._id } }, $inc: { revision: 1 } });
  res.json({ message: 'Product deleted' });
};


