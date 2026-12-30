
const XLSX = require("xlsx");
const Product = require("../models/Product");

// Normalize text for duplicate comparison
const normalize = (value) =>
  String(value || "").trim().toLowerCase();

// Parse Excel array columns
const parseArray = (value, fieldName) => {
  if (!value) return [];

  if (Array.isArray(value)) return value;

  const text = String(value).trim();

  if (!text) return [];

  try {
    const parsed = JSON.parse(text);

    if (!Array.isArray(parsed)) {
      throw new Error();
    }

    return parsed;
  } catch {
    if (fieldName === "images" ||
        fieldName === "specifications") {
      return text.split("|").map((item) => item.trim()).filter(Boolean);
    }

    throw new Error(`${fieldName} must contain valid JSON array`);
  }
};

// Parse Excel boolean values
const parseBoolean = (value, defaultValue = true) => {
  if (value === "" || value === undefined || value === null) {
    return defaultValue;
  }

  if (typeof value === "boolean") return value;

  const normalized = String(value).trim().toLowerCase();

  if (["true", "1", "yes"].includes(normalized)) return true;
  if (["false", "0", "no"].includes(normalized)) return false;

  throw new Error("inStock must be TRUE or FALSE");
};

// IMPORT ALL PRODUCTS

exports.importProducts = async (req, res) => {
  if (!req.file) {
    return res.status(400).json({
      message: "Please upload an Excel file",
    });
  }

  const workbook = XLSX.read(req.file.buffer, {
    type: "buffer",
  });

  const sheetName = workbook.SheetNames[0];

  if (!sheetName) {
    return res.status(400).json({
      message: "Excel sheet is empty",
    });
  }

  const worksheet = workbook.Sheets[sheetName];

  const rows = XLSX.utils.sheet_to_json(worksheet, {
    defval: "",
    raw: false,
  });

  if (!rows.length) {
    return res.status(400).json({
      message: "Excel file contains no product records",
    });
  }

  if (rows.length > 1000) {
    return res.status(400).json({
      message: "Maximum 1000 products can be imported at once",
    });
  }

  const existingProducts = await Product.find({}).lean();

  const existingMap = new Map(
    existingProducts.map((product) => [
      `${normalize(product.name)}::${normalize(product.category)}`,
      product,
    ])
  );

  const productsToInsert = [];
  const productsToUpdate = [];
  const errors = [];
  const processedKeys = new Set();

  let skipped = 0;

  for (let index = 0; index < rows.length; index++) {
    const row = rows[index];
    const rowNumber = index + 2;

    try {
      const name = String(row.name || "").trim();
      const category = String(row.category || "").trim();

      if (!name || !category) {
        throw new Error("Name and category are required");
      }

      const key = `${normalize(name)}::${normalize(category)}`;

      // Skip duplicate entries inside Excel
      if (processedKeys.has(key)) {
        skipped++;
        continue;
      }

      processedKeys.add(key);

      const productData = {
        name,
        category,
        price: Number(row.price),
        originalPrice:
          row.originalPrice === ""
            ? 0
            : Number(row.originalPrice),
        rating:
          row.rating === "" ? 0 : Number(row.rating),
        reviews:
          row.reviews === "" ? 0 : Number(row.reviews),
        badge: row.badge || null,
        description: String(row.description || "").trim(),
        images: parseArray(row.images, "images"),
        inStock: parseBoolean(row.inStock),
        specifications: parseArray(
          row.specifications,
          "specifications"
        ),
        faqs: parseArray(row.faqs, "faqs"),
      };

      const existingProduct = existingMap.get(key);

      if (!existingProduct) {
        const product = new Product(productData);

        await product.validate();

        productsToInsert.push(product);
        continue;
      }

      // Compare incoming data with existing product
      const product = new Product({
        ...existingProduct,
        ...productData,
      });

      await product.validate();

      const fieldsToUpdate = {};

      for (const field of Object.keys(productData)) {
        const oldValue = JSON.stringify(
          existingProduct[field] ?? null
        );

        const newValue = JSON.stringify(
          productData[field] ?? null
        );

        if (oldValue !== newValue) {
          fieldsToUpdate[field] = productData[field];
        }
      }

      if (Object.keys(fieldsToUpdate).length === 0) {
        skipped++;
        continue;
      }

      productsToUpdate.push({
        id: existingProduct._id,
        data: fieldsToUpdate,
      });

    } catch (error) {
      errors.push({
        row: rowNumber,
        name: row.name || "",
        error: error.message,
      });
    }
  }

  let inserted = [];
  let updated = 0;

  if (productsToInsert.length) {
    inserted = await Product.insertMany(productsToInsert, {
      ordered: false,
    });
  }

  for (const item of productsToUpdate) {
    await Product.findByIdAndUpdate(
      item.id,
      { $set: item.data },
      { runValidators: true }
    );

    updated++;
  }

  return res.status(200).json({
    message: "Product import completed",

    summary: {
      total: rows.length,
      inserted: inserted.length,
      updated,
      skipped,
      failed: errors.length,
    },

    errors,
  });
};


// EXPORT ALL PRODUCTS
exports.exportProducts = async (req, res) => {
  const products = await Product.find({})
    .select("-__v")
    .lean();

  const excelData = products.map((product) => ({
    name: product.name,
    category: product.category,
    price: product.price,
    originalPrice: product.originalPrice,
    rating: product.rating,
    reviews: product.reviews,
    badge: product.badge || "",
    description: product.description,

    // Store arrays as JSON strings in Excel
    images: JSON.stringify(product.images || []),

    inStock: product.inStock,

    specifications: JSON.stringify(
      product.specifications || []
    ),

    faqs: JSON.stringify(product.faqs || []),

    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
  }));

  const worksheet = XLSX.utils.json_to_sheet(excelData);

  const workbook = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(
    workbook,
    worksheet,
    "Products"
  );

  const buffer = XLSX.write(workbook, {
    type: "buffer",
    bookType: "xlsx",
  });

  const filename = `products-export-${Date.now()}.xlsx`;

  res.setHeader(
    "Content-Type",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );

  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${filename}"`
  );

  res.setHeader("Content-Length", buffer.length);

  return res.send(buffer);
};
