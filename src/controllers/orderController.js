const crypto = require("node:crypto");
const Razorpay = require("razorpay");
const Cart = require("../models/Cart");
const Order = require("../models/Order");
const Product = require("../models/Product");
const {
  calculateItems,
  canTransitionOrder,
  requestFingerprint,
} = require("../utils/order");
const {
  httpError,
  mongoObjectId,
  validateCustomer,
  validateItems,
  validateIdempotencyKey,
  validateOrderLimit,
  validateOrderStatus,
  validateRazorpayCallback,
  toMinorUnits,
} = require("../utils/validation");

async function findIdempotentOrder(userId, key, fingerprint) {
  const order = await Order.findOne({ user: userId, idempotencyKey: key });
  if (order && order.requestFingerprint !== fingerprint) {
    throw httpError(
      409,
      "Idempotency-Key was already used with a different request",
    );
  }
  return order;
}

function razorpayResult(order, status = 200) {
  if (
    !order.payment.razorpayOrderId ||
    !order.payment.keyId ||
    !order.payment.amountMinorUnits
  ) {
    throw httpError(409, "Online payment order is not ready");
  }
  return {
    status,
    body: {
      order: serializeOrder(order),
      orderId: order._id.toString(),
      razorpayOrderId: order.payment.razorpayOrderId,
      amount: order.payment.amountMinorUnits,
      currency: order.payment.currency,
      keyId: order.payment.keyId,
    },
  };
}

function serializeOrder(order) {
  return {
    id: order._id.toString(),
    reference: order.reference,
    createdAt: order.createdAt,
    customer: order.customer,
    items: order.items,
    subtotal: order.subtotal,
    discount: order.discount,
    shipping: order.shipping,
    total: order.total,
    status: order.status,
    paymentMethod: order.payment.platform === "COD" ? "cod" : "online",
    demoPayment: false,
    paymentId: order.payment.transactionId,
    payment: {
      platform: order.payment.platform,
      status: order.payment.status,
      transactionId: order.payment.transactionId,
      currency: order.payment.currency,
    },
    updatedAt: order.updatedAt,
  };
}

function logRazorpayFailure(action, error) {
  console.error(`Razorpay ${action} failed`, {
    name: error && typeof error.name === "string" ? error.name : "Error",
  });
}

async function currentCart(userId) {
  const cart = await Cart.findOne({ user: userId }).populate("items.product");
  if (!cart || !cart.items.length) throw httpError(400, "Your cart is empty");
  const totals = calculateItems(
    cart.items.map((item) => ({
      product: item.product,
      quantity: item.quantity,
    })),
  );
  return { totals, cartRevision: cart.revision, clearCartAfterPayment: true };
}

async function buyNowItems(items) {
  const productIds = items.map((item) => item.productId);
  const products = await Product.find({ _id: { $in: productIds } });
  if (products.length !== productIds.length)
    throw httpError(404, "One or more products were not found");
  const productsById = new Map(
    products.map((product) => [product._id.toString(), product]),
  );
  const totals = calculateItems(
    items.map((item) => ({
      product: productsById.get(item.productId),
      quantity: item.quantity,
    })),
  );
  return { totals, cartRevision: 0, clearCartAfterPayment: false };
}

async function checkoutItems(userId, requestItems) {
  return requestItems === undefined
    ? currentCart(userId)
    : buyNowItems(requestItems);
}

async function persistOrder(userId, checkout, customer, payment) {
  const reference = `ALP-${new Date().toISOString().slice(2, 10).replace(/-/g, "")}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
  return Order.create({
    user: userId,
    reference,
    customer,
    ...checkout.totals,
    payment,
    cartRevision: checkout.cartRevision,
    clearCartAfterPayment: checkout.clearCartAfterPayment,
    idempotencyKey: checkout.idempotencyKey,
    requestFingerprint: checkout.requestFingerprint,
    status: "pending",
  });
}

async function clearCartAfterOrder(userId, cartRevision) {
  await Cart.updateOne(
    { user: userId, revision: cartRevision },
    { $set: { items: [] }, $inc: { revision: 1 } },
  );
}

async function clearCartForOrder(userId, order) {
  if (order.clearCartAfterPayment) {
    await clearCartAfterOrder(userId, order.cartRevision);
  }
}

exports.listMine = async (req, res) => {
  const orders = await Order.find({ user: req.user._id })
    .sort({ createdAt: -1 })
    .lean();
  res.json({ orders: orders.map(serializeOrder) });
};

exports.listAll = async (req, res) => {
  const limit = validateOrderLimit(req.query.limit);
  const orders = await Order.find().sort({ createdAt: -1 }).limit(limit).lean();
  res.json({ orders: orders.map(serializeOrder) });
};

exports.createCod = async (req, res) => {
  const key = validateIdempotencyKey(req.get("Idempotency-Key"));
  const customer = validateCustomer(req.body && req.body.customer);
  const requestedItems =
    req.body && req.body.items !== undefined
      ? validateItems(req.body.items)
      : undefined;
  const fingerprint = requestFingerprint("COD", customer, requestedItems);
  const existing = await findIdempotentOrder(req.user._id, key, fingerprint);
  if (existing) {
    await clearCartForOrder(req.user._id, existing);
    return res.json({ order: serializeOrder(existing) });
  }

  const checkout = await checkoutItems(req.user._id, requestedItems);
  if (checkout.clearCartAfterPayment) {
    const activePayment = await Order.findOne({
      user: req.user._id,
      cartRevision: checkout.cartRevision,
      clearCartAfterPayment: true,
      "payment.platform": "Razorpay",
      "payment.status": "created",
    });
    if (activePayment) {
      throw httpError(
        409,
        "An online payment is already in progress for this cart",
      );
    }
  }
  checkout.idempotencyKey = key;
  checkout.requestFingerprint = fingerprint;
  let order;
  try {
    order = await persistOrder(req.user._id, checkout, customer, {
      platform: "COD",
      status: "pending",
      transactionId: null,
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    const duplicate = await findIdempotentOrder(req.user._id, key, fingerprint);
    if (!duplicate) throw error;
    await clearCartForOrder(req.user._id, duplicate);
    return res.json({ order: serializeOrder(duplicate) });
  }
  await clearCartForOrder(req.user._id, order);
  res.status(201).json({ order: serializeOrder(order) });
};

exports.createRazorpay = async (req, res) => {
  const key = validateIdempotencyKey(req.get("Idempotency-Key"));
  const customer = validateCustomer(req.body && req.body.customer);
  const requestedItems =
    req.body && req.body.items !== undefined
      ? validateItems(req.body.items)
      : undefined;
  const fingerprint = requestFingerprint("Razorpay", customer, requestedItems);
  const existing = await findIdempotentOrder(req.user._id, key, fingerprint);
  if (existing) {
    const result = razorpayResult(existing);
    return res.status(result.status).json(result.body);
  }

  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret)
    throw httpError(503, "Online payments are not configured");
  const checkout = await checkoutItems(req.user._id, requestedItems);
  if (checkout.clearCartAfterPayment) {
    const activePayment = await Order.findOne({
      user: req.user._id,
      cartRevision: checkout.cartRevision,
      clearCartAfterPayment: true,
      "payment.platform": "Razorpay",
      "payment.status": "created",
    });
    if (activePayment) {
      if (activePayment.requestFingerprint !== fingerprint) {
        throw httpError(
          409,
          "Cancel the active online payment before changing checkout details",
        );
      }
      const result = razorpayResult(activePayment);
      return res.status(result.status).json(result.body);
    }
  }
  checkout.idempotencyKey = key;
  checkout.requestFingerprint = fingerprint;
  const amount = toMinorUnits(checkout.totals.total);
  const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
  let providerOrder;
  try {
    providerOrder = await razorpay.orders.create({
      amount,
      currency: "INR",
      receipt: `shop-${Date.now()}-${crypto.randomBytes(5).toString("hex")}`,
    });
  } catch (error) {
    logRazorpayFailure("order creation", error);
    throw httpError(502, "Unable to create online payment order");
  }
  let order;
  try {
    order = await persistOrder(req.user._id, checkout, customer, {
      platform: "Razorpay",
      status: "created",
      transactionId: null,
      razorpayOrderId: providerOrder.id,
      currency: providerOrder.currency,
      amountMinorUnits: providerOrder.amount,
      keyId,
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    const duplicate = await findIdempotentOrder(req.user._id, key, fingerprint);
    const activePayment =
      duplicate ||
      (checkout.clearCartAfterPayment
        ? await Order.findOne({
            user: req.user._id,
            cartRevision: checkout.cartRevision,
            clearCartAfterPayment: true,
            "payment.platform": "Razorpay",
            "payment.status": "created",
          })
        : null);
    if (!activePayment) throw error;
    if (activePayment.requestFingerprint !== fingerprint) {
      throw httpError(
        409,
        "Cancel the active online payment before changing checkout details",
      );
    }
    const result = razorpayResult(activePayment);
    return res.status(result.status).json(result.body);
  }
  const result = razorpayResult(order, 201);
  res.status(result.status).json(result.body);
};

exports.failRazorpay = async (req, res) => {
  const id = mongoObjectId(req.params.id, "Order ID is invalid");
  const order = await Order.findOne({ _id: id, user: req.user._id });
  if (!order) throw httpError(404, "Order not found");
  if (order.payment.platform !== "Razorpay")
    throw httpError(400, "Order is not an online payment order");
  if (order.payment.status === "paid" || order.payment.status === "cancelled") {
    return res.json({ order: serializeOrder(order) });
  }
  if (order.payment.status === "created") {
    const failed = await Order.findOneAndUpdate(
      { _id: id, user: req.user._id, "payment.status": "created" },
      { $set: { "payment.status": "failed" } },
      { new: true },
    );
    if (failed) return res.json({ order: serializeOrder(failed) });
    const current = await Order.findOne({ _id: id, user: req.user._id });
    if (!current) throw httpError(404, "Order not found");
    return res.json({ order: serializeOrder(current) });
  }
  return res.json({ order: serializeOrder(order) });
};

exports.verifyRazorpay = async (req, res) => {
  const id = mongoObjectId(req.params.id, "Order ID is invalid");
  const { razorpayOrderId, paymentId, signature } = validateRazorpayCallback(
    req.body,
  );

  const order = await Order.findOne({ _id: id, user: req.user._id });
  if (!order) throw httpError(404, "Order not found");
  if (order.payment.platform !== "Razorpay")
    throw httpError(400, "Order is not an online payment order");
  if (order.payment.razorpayOrderId !== razorpayOrderId)
    throw httpError(400, "Razorpay order does not match");

  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret)
    throw httpError(503, "Online payments are not configured");
  const expected = crypto
    .createHmac("sha256", keySecret)
    .update(`${razorpayOrderId}|${paymentId}`)
    .digest();
  const supplied = Buffer.from(signature, "hex");
  if (
    supplied.length !== expected.length ||
    !crypto.timingSafeEqual(expected, supplied)
  ) {
    throw httpError(400, "Razorpay signature verification failed");
  }

  if (order.payment.status === "paid") {
    if (order.payment.transactionId !== paymentId)
      throw httpError(409, "Order was paid with a different transaction");
    await clearCartForOrder(req.user._id, order);
    return res.json({ order: serializeOrder(order) });
  }
  if (!["created", "failed", "cancelled"].includes(order.payment.status)) {
    throw httpError(409, "Payment is no longer payable");
  }

  const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
  let providerPayment;
  try {
    providerPayment = await razorpay.payments.fetch(paymentId);
  } catch (error) {
    logRazorpayFailure("payment lookup", error);
    throw httpError(502, "Unable to confirm the payment with Razorpay");
  }
  if (
    providerPayment.order_id !== razorpayOrderId ||
    providerPayment.amount !== order.payment.amountMinorUnits ||
    providerPayment.currency !== order.payment.currency
  ) {
    throw httpError(400, "Razorpay payment details do not match this order");
  }
  if (providerPayment.status === "authorized") {
    try {
      providerPayment = await razorpay.payments.capture(
        paymentId,
        order.payment.amountMinorUnits,
        order.payment.currency,
      );
    } catch (error) {
      logRazorpayFailure("payment capture", error);
      throw httpError(
        502,
        "Payment is authorized but could not be captured; retry verification before placing another order",
      );
    }
  }
  if (providerPayment.status !== "captured") {
    throw httpError(409, "Razorpay has not confirmed a captured payment");
  }

  const updated = await Order.findOneAndUpdate(
    {
      _id: id,
      user: req.user._id,
      "payment.status": { $in: ["created", "failed", "cancelled"] },
      "payment.razorpayOrderId": razorpayOrderId,
    },
    { $set: { "payment.status": "paid", "payment.transactionId": paymentId } },
    { new: true },
  );
  if (!updated) {
    const current = await Order.findOne({ _id: id, user: req.user._id });
    if (
      current &&
      current.payment.status === "paid" &&
      current.payment.transactionId === paymentId
    ) {
      await clearCartForOrder(req.user._id, current);
      return res.json({ order: serializeOrder(current) });
    }
    throw httpError(409, "Payment is no longer payable");
  }
  await clearCartForOrder(req.user._id, updated);
  res.json({ order: serializeOrder(updated) });
};

exports.cancel = async (req, res) => {
  const id = mongoObjectId(req.params.id, "Order ID is invalid");
  const order = await Order.findOne({ _id: id, user: req.user._id });
  if (!order) throw httpError(404, "Order not found");
  if (order.payment.platform !== "Razorpay")
    throw httpError(400, "Only online payment orders can be cancelled here");
  const cancelled = await Order.findOneAndUpdate(
    {
      _id: id,
      user: req.user._id,
      "payment.status": { $in: ["created", "failed"] },
    },
    { $set: { "payment.status": "cancelled" } },
    { new: true },
  );
  if (cancelled) return res.json({ order: serializeOrder(cancelled) });

  const current = await Order.findOne({ _id: id, user: req.user._id });
  if (!current) throw httpError(404, "Order not found");
  if (current.payment.status === "paid")
    throw httpError(409, "A paid order cannot be cancelled here");
  res.json({ order: serializeOrder(current) });
};

exports.updateStatus = async (req, res) => {
  const id = mongoObjectId(req.params.id, "Order ID is invalid");
  const nextStatus = validateOrderStatus(req.body && req.body.status);
  const order = await Order.findById(id);
  if (!order) throw httpError(404, "Order not found");
  if (
    order.payment.platform === "Razorpay" &&
    order.payment.status !== "paid"
  ) {
    throw httpError(
      409,
      "An online order must be paid before delivery can be updated",
    );
  }
  if (!canTransitionOrder(order.status, nextStatus)) {
    throw httpError(
      409,
      "Order status can only transition pending to accepted to delivered",
    );
  }
  order.status = nextStatus;
  await order.save();
  res.json({ order: serializeOrder(order) });
};
