const mongoose = require("mongoose");

const customerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },
    phone: { type: String, required: true, trim: true, maxlength: 30 },
    houseBuilding: { type: String, required: true, trim: true, maxlength: 200 },
    street: { type: String, required: true, trim: true, maxlength: 200 },
    area: { type: String, required: true, trim: true, maxlength: 200 },
    city: { type: String, required: true, trim: true, maxlength: 100 },
    state: { type: String, required: true, trim: true, maxlength: 100 },
    postalCode: { type: String, required: true, trim: true, maxlength: 30 },
    country: { type: String, required: true, trim: true, maxlength: 100 },
    address: { type: String, trim: true, maxlength: 1000 },
  },
  { _id: false },
);

const orderSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    reference: { type: String, required: true, unique: true },
    customer: { type: customerSchema, required: true },
    items: [
      {
        productId: { type: String, required: true },
        name: { type: String, required: true },
        price: { type: Number, required: true },
        quantity: { type: Number, required: true },
        images: { type: [String], default: [] },
      },
    ],
    subtotal: { type: Number, required: true, min: 0 },
    discount: { type: Number, required: true, default: 0, min: 0 },
    shipping: { type: Number, required: true, default: 0, min: 0 },
    total: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ["pending", "accepted", "delivered"],
      default: "pending",
    },
    payment: {
      platform: { type: String, enum: ["COD", "Razorpay"], required: true },
      status: {
        type: String,
        enum: ["pending", "created", "failed", "paid", "cancelled"],
        required: true,
      },
      transactionId: { type: String, default: null },
      razorpayOrderId: { type: String, default: null },
      currency: { type: String, default: "INR" },
      amountMinorUnits: { type: Number, default: null },
      keyId: { type: String, default: null },
    },
    cartRevision: { type: Number, required: true },
    clearCartAfterPayment: { type: Boolean, required: true, default: true },
    idempotencyKey: { type: String, required: true },
    requestFingerprint: { type: String, required: true },
  },
  { timestamps: true },
);

orderSchema.index(
  { user: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: "string" } },
  },
);
orderSchema.index(
  { user: 1, cartRevision: 1 },
  {
    unique: true,
    partialFilterExpression: {
      clearCartAfterPayment: true,
      "payment.status": "paid",
    },
  },
);
orderSchema.index(
  { cartRevision: 1, user: 1 },
  {
    unique: true,
    name: "cart_revision_user_razorpay_created_unique",
    partialFilterExpression: {
      clearCartAfterPayment: true,
      "payment.platform": "Razorpay",
      "payment.status": "created",
    },
  },
);

module.exports = mongoose.models.Order || mongoose.model("Order", orderSchema);
