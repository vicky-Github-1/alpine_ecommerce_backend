const Order = require("../models/Order");
const Product = require("../models/Product");
const User = require("../models/User");

exports.getAdminDashboard = async (req, res) => {
  const [productStats, orderData, customerData] = await Promise.all([
    Product.aggregate([
      {
        $group: {
          _id: null,
          totalProducts: { $sum: 1 },
          inStockProducts: {
            $sum: { $cond: ["$inStock", 1, 0] },
          },
        },
      },
    ]),
    Order.aggregate([
      {
        $facet: {
          summary: [
            {
              $group: {
                _id: null,
                totalOrders: { $sum: 1 },
                pendingOrders: {
                  $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] },
                },
                acceptedOrders: {
                  $sum: { $cond: [{ $eq: ["$status", "accepted"] }, 1, 0] },
                },
                deliveredOrders: {
                  $sum: { $cond: [{ $eq: ["$status", "delivered"] }, 1, 0] },
                },
                paidRevenue: {
                  $sum: {
                    $cond: [{ $eq: ["$payment.status", "paid"] }, "$total", 0],
                  },
                },
              },
            },
            { $project: { _id: 0 } },
          ],
          recentOrders: [
            { $sort: { createdAt: -1, _id: -1 } },
            { $limit: 5 },
            {
              $project: {
                _id: 0,
                id: { $toString: "$_id" },
                reference: 1,
                createdAt: 1,
                total: 1,
                status: 1,
                customer: {
                  name: "$customer.name",
                  email: "$customer.email",
                },
              },
            },
          ],
        },
      },
    ]),
    User.aggregate([
      { $match: { role: "customer" } },
      {
        $facet: {
          summary: [{ $count: "totalCustomers" }],
          recentCustomers: [
            { $sort: { createdAt: -1, _id: -1 } },
            { $limit: 5 },
            {
              $project: {
                _id: 0,
                id: { $toString: "$_id" },
                name: 1,
                email: 1,
                phone: 1,
                createdAt: 1,
              },
            },
          ],
        },
      },
    ]),
  ]);

  const orderSummary = orderData[0]?.summary[0] ?? {};
  const customerSummary = customerData[0]?.summary[0] ?? {};

  res.json({
    stats: {
      totalProducts: productStats[0]?.totalProducts ?? 0,
      inStockProducts: productStats[0]?.inStockProducts ?? 0,
      totalOrders: orderSummary.totalOrders ?? 0,
      pendingOrders: orderSummary.pendingOrders ?? 0,
      acceptedOrders: orderSummary.acceptedOrders ?? 0,
      deliveredOrders: orderSummary.deliveredOrders ?? 0,
      paidRevenue: orderSummary.paidRevenue ?? 0,
      totalCustomers: customerSummary.totalCustomers ?? 0,
    },
    recentOrders: orderData[0]?.recentOrders ?? [],
    recentCustomers: customerData[0]?.recentCustomers ?? [],
  });
};
