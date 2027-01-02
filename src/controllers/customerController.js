const User = require("../models/User");
const Order = require("../models/Order");
const { httpError, parsePagination, escapeRegex } = require("../utils/validation");

exports.getAllCustomers = async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
  const match = { role: "customer" };
  if (search) {
    const expression = new RegExp(escapeRegex(search), "i");
    match.$or = [
      { name: expression },
      { email: expression },
      { phone: expression },
    ];
  }

  const sortBy = req.query.sortBy || "lastOrderAt";
  const sortFields = {
    lastOrderAt: "orderSummary.lastOrderAt",
    name: "name",
    email: "email",
    createdAt: "createdAt",
  };
  if (!sortFields[sortBy]) throw httpError(400, "Invalid customer sort field");
  const sortOrder = req.query.sortOrder || "desc";
  if (!["asc", "desc"].includes(sortOrder)) {
    throw httpError(400, "sortOrder must be asc or desc");
  }
  const direction = sortOrder === "asc" ? 1 : -1;
  const sort = { [sortFields[sortBy]]: direction };
  if (sortFields[sortBy] !== "createdAt") sort.createdAt = -1;
  sort._id = 1;

  const [result] = await User.aggregate([
    { $match: match },
    {
      $lookup: {
        from: Order.collection.name,
        let: { customerId: "$_id" },
        pipeline: [
          { $match: { $expr: { $eq: ["$user", "$$customerId"] } } },
          {
            $group: {
              _id: null,
              orders: { $sum: 1 },
              lifetimeValue: { $sum: "$total" },
              lastOrderAt: { $max: "$createdAt" },
            },
          },
        ],
        as: "orderSummary",
      },
    },
    {
      $set: {
        orderSummary: {
          $ifNull: [
            { $arrayElemAt: ["$orderSummary", 0] },
            { orders: 0, lifetimeValue: 0, lastOrderAt: null },
          ],
        },
      },
    },
    {
      $facet: {
        customers: [
          { $sort: sort },
          { $skip: skip },
          { $limit: limit },
          {
            $project: {
              _id: 0,
              name: 1,
              email: 1,
              phone: 1,
              orders: "$orderSummary.orders",
              lifetimeValue: "$orderSummary.lifetimeValue",
              lastOrderAt: "$orderSummary.lastOrderAt",
            },
          },
        ],
        total: [{ $count: "totalRecords" }],
      },
    },
  ]);
  const totalRecords = result?.total[0]?.totalRecords ?? 0;

  res.json({
    customers: result?.customers ?? [],
    pagination: {
      page,
      limit,
      totalRecords,
      totalPages: Math.ceil(totalRecords / limit),
    },
  });
};