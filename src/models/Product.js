const mongoose = require("mongoose");

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 200 },
    category: { type: String, required: true, trim: true, maxlength: 100 },
    price: { type: Number, required: true, min: 0 },
    originalPrice: { type: Number, default: 0, min: 0 },
    rating: { type: Number, default: 0, min: 0, max: 5 },
    reviews: { type: Number, default: 0, min: 0 },
    badge: { type: String, default: null, maxlength: 80 },
    description: { type: String, required: true, trim: true, maxlength: 5000 },
    images: { type: [String], default: [] },
    inStock: { type: Boolean, default: true },
    specifications: { type: [String], default: [] },
    faqs: {
      type: [
        {
          question: { type: String, maxlength: 500 },
          answer: { type: String, maxlength: 3000 },
        },
      ],
      default: [],
    },
  },
  { timestamps: true, versionKey: false },
);

module.exports =
  mongoose.models.Product || mongoose.model("Product", productSchema);
