const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Product = require("../src/models/Product");
const Order = require("../src/models/Order");
const User = require("../src/models/User");
const productController = require("../src/controllers/productController");
const orderController = require("../src/controllers/orderController");
const customerController = require("../src/controllers/customerController");

function stubMethod(t, model, method, replacement) {
  const hadOwnMethod = Object.hasOwn(model, method);
  const originalMethod = model[method];
  model[method] = replacement;
  t.after(() => {
    if (hadOwnMethod) model[method] = originalMethod;
    else delete model[method];
  });
}

function queryMock(result, captured) {
  return {
    sort(value) { captured.sort = value; return this; },
    skip(value) { captured.skip = value; return this; },
    limit(value) { captured.limit = value; return this; },
    lean: async () => result,
  };
}

function responseMock() {
  return {
    body: null,
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test("admin product list searches, filters, sorts, and pages in the database", async (t) => {
  const captured = {};
  const item = {
    _id: new mongoose.Types.ObjectId(),
    name: "Chair",
    category: "Home",
    price: 250,
    originalPrice: 300,
    rating: 4.5,
    reviews: 9,
    badge: null,
    description: "Wood chair",
    images: [],
    inStock: true,
    specifications: [],
    faqs: [],
  };
  stubMethod(t, Product, "find", (filter) => {
    captured.filter = filter;
    return queryMock([item], captured);
  });
  stubMethod(t, Product, "countDocuments", async () => 23);
  stubMethod(t, Product, "distinct", async () => ["Home", "Office"]);

  const response = responseMock();
  await productController.listAdmin({
    query: {
      page: "2",
      limit: "10",
      search: "chair.*",
      category: "Home",
      stock: "in",
      sort: "price-low",
    },
  }, response);

  assert.equal(captured.skip, 10);
  assert.equal(captured.limit, 10);
  assert.deepEqual(captured.sort, { price: 1, _id: 1 });
  assert.equal(captured.filter.category, "Home");
  assert.equal(captured.filter.inStock, true);
  assert.equal(captured.filter.$or[0].name.source, "chair\\.\\*");
  assert.equal(response.body.products.length, 1);
  assert.deepEqual(response.body.categories, ["Home", "Office"]);
  assert.deepEqual(response.body.pagination, {
    page: 2,
    limit: 10,
    totalRecords: 23,
    totalPages: 3,
  });
});

test("admin category aggregation returns only the requested page", async (t) => {
  let pipeline;
  stubMethod(t, Product, "aggregate", async (value) => {
    pipeline = value;
    return [{
      categories: [{ name: "Home", count: 14, inStock: 11 }],
      total: [{ totalRecords: 12 }],
    }];
  });

  const response = responseMock();
  await productController.listAdminCategories({
    query: {
      page: "2",
      limit: "10",
      search: "home",
      sortBy: "name",
      sortOrder: "desc",
    },
  }, response);

  assert.equal(pipeline[0].$match.category.$regex, "home");
  assert.equal(pipeline[2].$facet.categories.find((stage) => stage.$skip)?.$skip, 10);
  assert.deepEqual(pipeline[2].$facet.categories.find((stage) => stage.$sort)?.$sort, { _id: -1 });
  assert.deepEqual(response.body.pagination, {
    page: 2,
    limit: 10,
    totalRecords: 12,
    totalPages: 2,
  });
});

test("admin order list applies search and status filters before pagination", async (t) => {
  const captured = {};
  const order = {
    _id: new mongoose.Types.ObjectId(),
    reference: "ALP-1",
    customer: { name: "Customer", email: "customer@example.com" },
    items: [],
    subtotal: 100,
    discount: 0,
    shipping: 0,
    total: 100,
    status: "pending",
    payment: { platform: "COD", status: "paid", transactionId: null },
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
  };
  stubMethod(t, Order, "find", (filter) => {
    captured.filter = filter;
    return queryMock([order], captured);
  });
  stubMethod(t, Order, "countDocuments", async () => 21);
  stubMethod(t, Order, "aggregate", async (pipeline) => {
    captured.aggregate = pipeline;
    return [{ collectedTotal: 1200 }];
  });

  const response = responseMock();
  await orderController.listAll({
    query: {
      page: "2",
      limit: "10",
      search: "ALP-",
      status: "pending",
      paymentStatus: "paid",
      method: "COD",
      sortBy: "total",
      sortOrder: "asc",
    },
  }, response);

  assert.equal(captured.skip, 10);
  assert.equal(captured.limit, 10);
  assert.deepEqual(captured.sort, { total: 1, _id: 1 });
  assert.equal(captured.filter.$and.length, 4);
  assert.deepEqual(response.body.pagination, {
    page: 2,
    limit: 10,
    totalRecords: 21,
    totalPages: 3,
  });
  assert.equal(response.body.summary.collectedTotal, 1200);
});

test("admin order detail returns the saved order snapshot without payment credentials", async (t) => {
  const id = new mongoose.Types.ObjectId();
  const order = {
    _id: id,
    reference: "ALP-DETAIL",
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    customer: {
      name: "Customer",
      email: "customer@example.com",
      phone: "1234567890",
      houseBuilding: "10 Main Road",
      street: "Main Road",
      area: "Central",
      city: "Pune",
      state: "Maharashtra",
      postalCode: "411001",
      country: "India",
    },
    items: [{
      productId: "product-1",
      name: "Chair",
      price: 250,
      quantity: 2,
      images: ["https://example.com/chair.jpg"],
    }],
    subtotal: 500,
    discount: 50,
    shipping: 25,
    total: 475,
    status: "accepted",
    payment: {
      platform: "Razorpay",
      status: "paid",
      transactionId: "payment-1",
      currency: "INR",
      keyId: "private-key",
      razorpayOrderId: "provider-order-1",
    },
  };
  stubMethod(t, Order, "findById", (orderId) => {
    assert.equal(orderId, id.toString());
    return { lean: async () => order };
  });

  const response = responseMock();
  await orderController.getAdminById({ params: { id: id.toString() } }, response);

  assert.equal(response.body.order.id, id.toString());
  assert.deepEqual(response.body.order.customer, order.customer);
  assert.deepEqual(response.body.order.items, order.items);
  assert.equal(response.body.order.total, 475);
  assert.deepEqual(response.body.order.payment, {
    platform: "Razorpay",
    status: "paid",
    transactionId: "payment-1",
    currency: "INR",
  });
});

test("admin order detail reports invalid and missing IDs", async (t) => {
  stubMethod(t, Order, "findById", () => ({ lean: async () => null }));

  await assert.rejects(
    () => orderController.getAdminById({ params: { id: "invalid" } }, responseMock()),
    { status: 400, message: "Order ID is invalid" },
  );
  await assert.rejects(
    () => orderController.getAdminById({
      params: { id: new mongoose.Types.ObjectId().toString() },
    }, responseMock()),
    { status: 404, message: "Order not found" },
  );
});

test("admin customer list paginates aggregated customer order metrics", async (t) => {
  let pipeline;
  stubMethod(t, User, "aggregate", async (value) => {
    pipeline = value;
    return [{
      customers: [{
        name: "Customer",
        email: "customer@example.com",
        phone: "1234567890",
        orders: 2,
        lifetimeValue: 500,
        lastOrderAt: new Date("2026-01-01T00:00:00.000Z"),
      }],
      total: [{ totalRecords: 15 }],
    }];
  });

  const response = responseMock();
  await customerController.getAllCustomers({
    query: { page: "2", limit: "10", search: "customer" },
  }, response);

  assert.equal(pipeline[0].$match.role, "customer");
  assert.equal(pipeline.at(-1).$facet.customers.find((stage) => stage.$skip)?.$skip, 10);
  assert.equal(pipeline.at(-1).$facet.customers.find((stage) => stage.$limit)?.$limit, 10);
  assert.equal(response.body.customers.length, 1);
  assert.deepEqual(response.body.pagination, {
    page: 2,
    limit: 10,
    totalRecords: 15,
    totalPages: 2,
  });
});
