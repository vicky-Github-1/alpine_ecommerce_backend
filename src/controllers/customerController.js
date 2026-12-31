const User = require("../models/User");

exports.getAllCustomers = async (req, res) => {
  try {
    const customers = await User.find({ role: "customer" })
      .select("name email phone createdAt")
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({
      count: customers.length,
      customers,
    });
  } catch (error) {
    return res.status(500).json({
      error: "Failed to fetch customers",
    });
  }
};