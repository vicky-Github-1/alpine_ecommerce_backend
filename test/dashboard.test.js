const test = require("node:test");
const assert = require("node:assert/strict");
const Order = require("../src/models/Order");
const Product = require("../src/models/Product");
const User = require("../src/models/User");
const dashboardController = require("../src/controllers/dashboardController");

function stubAggregate(t, model, handler) {
  const hadOwnAggregate = Object.hasOwn(model, "aggregate");
  const originalAggregate = model.aggregate;
  model.aggregate = handler;
  t.after(() => {
    if (hadOwnAggregate) {
      model.aggregate = originalAggregate;
    } else {
      delete model.aggregate;
    }
  });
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

test("admin dashboard returns aggregated statistics and only five recent records", async (t) => {
  stubAggregate(t, Product, async (pipeline) => {
    assert.ok(pipeline[0].$group);
    return [{ totalProducts: 12, inStockProducts: 9 }];
  });

  stubAggregate(t, Order, async (pipeline) => {
    const facets = pipeline[0].$facet;
    assert.equal(facets.recentOrders.find((stage) => stage.$limit)?.$limit, 5);
    return [{
      summary: [{
        totalOrders: 31,
        pendingOrders: 4,
        acceptedOrders: 7,
        deliveredOrders: 20,
        paidRevenue: 45200,
      }],
      recentOrders: [{ id: "order-id", reference: "ALP-1" }],
    }];
  });

  stubAggregate(t, User, async (pipeline) => {
    assert.deepEqual(pipeline[0].$match, { role: "customer" });
    const facets = pipeline[1].$facet;
    assert.equal(facets.recentCustomers.find((stage) => stage.$limit)?.$limit, 5);
    return [{
      summary: [{ totalCustomers: 18 }],
      recentCustomers: [{ id: "customer-id", email: "customer@example.com" }],
    }];
  });

  const response = responseMock();
  await dashboardController.getAdminDashboard({}, response);

  assert.deepEqual(response.body, {
    stats: {
      totalProducts: 12,
      inStockProducts: 9,
      totalOrders: 31,
      pendingOrders: 4,
      acceptedOrders: 7,
      deliveredOrders: 20,
      paidRevenue: 45200,
      totalCustomers: 18,
    },
    recentOrders: [{ id: "order-id", reference: "ALP-1" }],
    recentCustomers: [{ id: "customer-id", email: "customer@example.com" }],
  });
});

test("admin dashboard returns zeroed statistics and empty lists when collections are empty", async (t) => {
  stubAggregate(t, Product, async () => []);
  stubAggregate(t, Order, async () => [{ summary: [], recentOrders: [] }]);
  stubAggregate(t, User, async () => [{ summary: [], recentCustomers: [] }]);

  const response = responseMock();
  await dashboardController.getAdminDashboard({}, response);

  assert.deepEqual(response.body, {
    stats: {
      totalProducts: 0,
      inStockProducts: 0,
      totalOrders: 0,
      pendingOrders: 0,
      acceptedOrders: 0,
      deliveredOrders: 0,
      paidRevenue: 0,
      totalCustomers: 0,
    },
    recentOrders: [],
    recentCustomers: [],
  });
});
