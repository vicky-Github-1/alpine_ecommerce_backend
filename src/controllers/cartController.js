
const Cart = require('../models/Cart');
const Product = require('../models/Product');
const {
  httpError,
  mongoObjectId,
  validateQuantity,
  validateItems,
} = require('../utils/validation');

async function findOrCreateCart(userId, initialItems) {
  let cart = await Cart.findOne({ user: userId });

  if (cart) return { cart, created: false };

  try {
    cart = await Cart.create({
      user: userId,
      items: initialItems,
    });

    return { cart, created: true };
  } catch (error) {
    if (error.code !== 11000) throw error;

    cart = await Cart.findOne({ user: userId });

    if (!cart) throw error;

    return { cart, created: false };
  }
}

async function responseItems(cart) {
  await cart.populate('items.product');

  return cart.items.filter((item) => item.product).map((item) => ({
    productId: item.product._id.toString(),
    quantity: item.quantity,
    product: {
      _id: item.product._id.toString(),
      name: item.product.name,
      category: item.product.category,
      price: item.product.price,
      originalPrice: item.product.originalPrice,
      images: item.product.images,
      inStock: item.product.inStock,
    },
  }));
}

function findCartItem(cart, product) {
  return cart.items.find(
    (item) => item.product.toString() === product._id.toString()
  );
}

// GET CART
exports.get = async (req, res) => {
  const cart = await Cart.findOne({ user: req.user._id });

  res.json({
    items: cart ? await responseItems(cart) : [],
  });
};

// ADD ITEM
exports.addItem = async (req, res) => {
  const productId = mongoObjectId(req.body && req.body.productId);
  const quantity = validateQuantity(req.body && req.body.quantity);

  const product = await Product.findById(productId);

  if (!product) throw httpError(404, 'Product not found');
  if (!product.inStock) throw httpError(409, 'Product is out of stock');

  const { cart, created } = await findOrCreateCart(req.user._id, [
    { product: product._id, quantity },
  ]);

  if (!created) {
    const item = findCartItem(cart, product);

    if (item && item.quantity + quantity > 99) {
      throw httpError(400, 'Cart quantity cannot exceed 99');
    }

    if (item) {
      item.quantity += quantity;
    } else {
      cart.items.push({ product: product._id, quantity });
    }
  }

  await cart.save();

  res.status(201).json({
    items: await responseItems(cart),
  });
};

// UPDATE ITEM
exports.updateItem = async (req, res) => {
  const productId = mongoObjectId(req.params.productId);
  const quantity = validateQuantity(req.body && req.body.quantity);

  const product = await Product.findById(productId);

  if (!product) throw httpError(404, 'Product not found');

  const cart = await Cart.findOne({ user: req.user._id });
  const item = cart && findCartItem(cart, product);

  if (!item) throw httpError(404, 'Cart item not found');

  item.quantity = quantity;

  await cart.save();

  res.json({
    items: await responseItems(cart),
  });
};

// REMOVE ITEM
exports.removeItem = async (req, res) => {
  const productId = mongoObjectId(req.params.productId);

  const product = await Product.findById(productId);

  if (!product) throw httpError(404, 'Cart item not found');

  const cart = await Cart.findOne({ user: req.user._id });

  if (!cart) throw httpError(404, 'Cart item not found');

  const before = cart.items.length;

  cart.items = cart.items.filter(
    (item) => item.product.toString() !== product._id.toString()
  );

  if (before === cart.items.length) {
    throw httpError(404, 'Cart item not found');
  }

  // Delete cart when no items remain
  if (cart.items.length === 0) {
    await Cart.deleteOne({ _id: cart._id });

    return res.json({ items: [] });
  }

  await cart.save();

  res.json({
    items: await responseItems(cart),
  });
};

// MERGE CART
exports.merge = async (req, res) => {
  const normalizedItems = validateItems(req.body && req.body.items, true);

  const quantities = new Map(
    normalizedItems.map(({ productId, quantity }) => [
      productId,
      quantity,
    ])
  );

  const ids = [...quantities.keys()];

  const products = await Product.find({
    _id: { $in: ids },
  });

  const foundProductIds = new Set(
    products.map((product) => product._id.toString())
  );

  const removedProductIds = ids.filter(
    (id) => !foundProductIds.has(id)
  );

  if (products.some((product) => !product.inStock)) {
    throw httpError(409, 'One or more products are out of stock');
  }

  // Do not create empty cart
  if (products.length === 0) {
    const existingCart = await Cart.findOne({
      user: req.user._id,
    });

    return res.json({
      items: existingCart ? await responseItems(existingCart) : [],
      removedProductIds,
    });
  }

  const initialItems = products.map((product) => ({
    product: product._id,
    quantity: quantities.get(product._id.toString()),
  }));

  const { cart, created } = await findOrCreateCart(
    req.user._id,
    initialItems
  );

  if (!created) {
    for (const product of products) {
      const item = findCartItem(cart, product);
      const quantity = quantities.get(product._id.toString());

      if (item && item.quantity + quantity > 99) {
        throw httpError(400, 'Cart quantity cannot exceed 99');
      }

      if (item) {
        item.quantity += quantity;
      } else {
        cart.items.push({
          product: product._id,
          quantity,
        });
      }
    }
  }

  await cart.save();

  res.json({
    items: await responseItems(cart),
    removedProductIds,
  });
};
