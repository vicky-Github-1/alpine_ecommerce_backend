const Product = require('../models/Product');
const Cart = require('../models/Cart');
const {
  httpError,
  mongoObjectId,
  validateProductInput,
  validateProductUpdate,
} = require('../utils/validation');

const PRODUCT_FIELDS = [
  '_id', 'name', 'category', 'price', 'originalPrice', 'rating', 'reviews',
  'badge', 'description', 'images', 'inStock', 'specifications', 'faqs',
];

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
  const input = validateProductInput(req.body);
  const product = await Product.create(input);
  res.status(201).json({ product: serializeProduct(product) });
};

exports.update = async (req, res) => {
  const id = mongoObjectId(req.params.id);
  const product = await Product.findById(id);
  if (!product) {
    throw httpError(404, 'Product not found');
  }

  const input = validateProductUpdate(req.body, product.toObject());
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


