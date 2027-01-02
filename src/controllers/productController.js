const Product = require('../models/Product');
const Cart = require('../models/Cart');
const {
  httpError,
  mongoObjectId,
  parsePagination,
  escapeRegex,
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

exports.listAdmin = async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

  if (search) {
    const expression = new RegExp(escapeRegex(search), 'i');
    filter.$or = [
      { name: expression },
      { category: expression },
      ...( /^[a-f\d]{24}$/i.test(search) ? [{ _id: search }] : []),
    ];
  }
  if (typeof req.query.category === 'string' && req.query.category !== 'all') {
    filter.category = req.query.category;
  }
  if (req.query.stock === 'in') filter.inStock = true;
  if (req.query.stock === 'out') filter.inStock = false;
  if (req.query.stock !== undefined && !['all', 'in', 'out'].includes(req.query.stock)) {
    throw httpError(400, 'stock must be all, in, or out');
  }

  const sortBy = req.query.sort || 'name';
  const sortOptions = {
    name: { name: 1, _id: 1 },
    'price-low': { price: 1, _id: 1 },
    'price-high': { price: -1, _id: -1 },
    newest: { _id: -1 },
  };
  const sort = sortOptions[sortBy];
  if (!sort) throw httpError(400, 'Invalid product sort option');

  const [products, totalRecords, categories] = await Promise.all([
    Product.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    Product.countDocuments(filter),
    Product.distinct('category'),
  ]);
  const totalPages = Math.ceil(totalRecords / limit);

  res.json({
    products: products.map(serializeProduct),
    categories: categories.sort((a, b) => a.localeCompare(b)),
    pagination: { page, limit, totalRecords, totalPages },
  });
};

exports.listAdminCategories = async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const sortBy = req.query.sortBy || 'name';
  const sortOrder = req.query.sortOrder || 'asc';
  if (sortBy !== 'name') throw httpError(400, 'Invalid category sort field');
  if (!['asc', 'desc'].includes(sortOrder)) {
    throw httpError(400, 'sortOrder must be asc or desc');
  }
  const match = search
    ? { category: { $regex: escapeRegex(search), $options: 'i' } }
    : {};

  const [result] = await Product.aggregate([
    { $match: match },
    {
      $group: {
        _id: '$category',
        count: { $sum: 1 },
        inStock: { $sum: { $cond: ['$inStock', 1, 0] } },
      },
    },
    {
      $facet: {
        categories: [
          { $sort: { _id: sortOrder === 'asc' ? 1 : -1 } },
          { $skip: skip },
          { $limit: limit },
          { $project: { _id: 0, name: '$_id', count: 1, inStock: 1 } },
        ],
        total: [{ $count: 'totalRecords' }],
      },
    },
  ]);
  const totalRecords = result?.total[0]?.totalRecords ?? 0;

  res.json({
    categories: result?.categories ?? [],
    pagination: {
      page,
      limit,
      totalRecords,
      totalPages: Math.ceil(totalRecords / limit),
    },
  });
};

exports.renameCategory = async (req, res) => {
  const oldName = typeof req.params.category === 'string' ? req.params.category.trim() : '';
  const newName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!oldName || oldName.length > 100 || !newName || newName.length > 100) {
    throw httpError(400, 'Category names must contain 1 to 100 characters');
  }
  if (oldName === newName) {
    throw httpError(400, 'New category name must be different');
  }

  const result = await Product.updateMany(
    { category: oldName },
    { $set: { category: newName } },
    { runValidators: true },
  );
  if (result.matchedCount === 0) {
    throw httpError(404, 'Category not found');
  }
  res.json({ name: newName, updatedProducts: result.modifiedCount });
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


