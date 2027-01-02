function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function mongoObjectId(value, message = 'Invalid product ID') {
  if (typeof value !== 'string' || !/^[a-f\d]{24}$/i.test(value)) {
    throw httpError(400, message);
  }
  return value.toLowerCase();
}

function validateQuantity(value) {
  if (!Number.isInteger(value) || value < 1 || value > 99) {
    throw httpError(400, 'Quantity must be between 1 and 99');
  }
  return value;
}

function validateCredentials(input, registering = false) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw httpError(400, 'Invalid request data');
  }

  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  const password = typeof input.password === 'string' ? input.password : '';
  const name = typeof input.name === 'string' ? input.name.trim() : '';

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw httpError(400, 'Valid email is required');
  }
  if (!password || password.length > 128 || (registering && password.length < 8)) {
    throw httpError(400, registering ? 'Password must be at least 8 characters' : 'Valid password is required');
  }
  if (registering && !name) {
    throw httpError(400, 'Name is required');
  }

  return { email, password, name };
}

function validatePhoneNumber(value) {
  const phone = typeof value === 'string' ? value.trim() : '';
  if (!/^[0-9+\-\s]{7,15}$/.test(phone)) {
    throw httpError(400, 'A valid phone number is required');
  }
  return phone;
}

function validateSavedAddresses(input) {
  if (!Array.isArray(input) || input.length > 10) {
    throw httpError(400, 'Addresses must be an array of at most 10 entries');
  }

  const fields = {
    houseBuilding: 200,
    street: 200,
    area: 200,
    city: 100,
    state: 100,
    postalCode: 20,
    country: 100,
  };
  const ids = new Set();
  let defaultCount = 0;
  const addresses = input.map((address) => {
    if (!address || typeof address !== 'object' || Array.isArray(address)) {
      throw httpError(400, 'Each address must be an object');
    }

    const id = typeof address.id === 'string' ? address.id.trim() : '';
    const label = typeof address.label === 'string' ? address.label.trim() : '';
    if (!/^[A-Za-z0-9._:-]{8,64}$/.test(id) || ids.has(id)) {
      throw httpError(400, 'Each address must have a unique valid ID');
    }
    if (!label || label.length > 50) {
      throw httpError(400, 'Each address must have a label of at most 50 characters');
    }
    ids.add(id);

    const result = { id, label, isDefault: address.isDefault === true };
    for (const [field, maxLength] of Object.entries(fields)) {
      const value = address[field] === undefined ? '' : address[field];
      if (typeof value !== 'string' || value.length > maxLength) {
        throw httpError(400, `Address ${field} must be a string of at most ${maxLength} characters`);
      }
      result[field] = value.trim();
    }
    if (result.isDefault) defaultCount += 1;
    return result;
  });

  if (defaultCount > 1) {
    throw httpError(400, 'Only one address can be the default');
  }
  if (addresses.length > 0 && defaultCount === 0) addresses[0].isDefault = true;
  return addresses;
}

function validateProductInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw httpError(400, 'A product object is required');
  }
  for (const field of ['name', 'category', 'description']) {
    if (typeof input[field] !== 'string' || !input[field].trim()) {
      throw httpError(400, `${field} is required`);
    }
  }
  if (!Number.isFinite(input.price) || input.price < 0) {
    throw httpError(400, 'Invalid product price');
  }
  if (input.originalPrice !== undefined && (
    !Number.isFinite(input.originalPrice) || input.originalPrice < input.price
  )) {
    throw httpError(400, 'Original price cannot be less than price');
  }
  if (input.images !== undefined && (
    !Array.isArray(input.images) ||
    input.images.length > 8 ||
    input.images.some((image) =>
      typeof image !== 'string' ||
      image.trim().length === 0 ||
      image.length > 2048 ||
      (!/^https:\/\//i.test(image) && !/^\/images\/[A-Za-z0-9._-]+$/.test(image))
    )
  )) {
    throw httpError(400, 'images must contain at most 8 secure image URLs');
  }

  const fields = [
    'name', 'category', 'price', 'originalPrice', 'rating', 'reviews',
    'badge', 'description', 'images', 'inStock', 'specifications', 'faqs',
  ];
  const product = Object.fromEntries(
    fields.filter((field) => input[field] !== undefined).map((field) => [field, input[field]])
  );
  product.originalPrice ??= product.price;
  return product;
}

function validateProductUpdate(input, currentProduct) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw httpError(400, 'A product object is required');
  }

  const fields = [
    'name', 'category', 'price', 'originalPrice', 'rating', 'reviews',
    'badge', 'description', 'images', 'inStock', 'specifications', 'faqs',
  ];
  const updates = Object.fromEntries(
    fields.filter((field) => input[field] !== undefined).map((field) => [field, input[field]])
  );
  if (Object.keys(updates).length === 0) {
    throw httpError(400, 'At least one product field is required');
  }

  return validateProductInput({ ...currentProduct, ...updates });
}

function validateCustomer(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw httpError(400, 'Customer details are required');
  }
  const fields = [
    'name', 'email', 'phone', 'houseBuilding', 'street', 'area',
    'city', 'state', 'postalCode', 'country',
  ];
  const customer = {};
  for (const field of fields) {
    if (typeof input[field] !== 'string' || !input[field].trim()) {
      throw httpError(400, `customer.${field} is required`);
    }
    customer[field] = input[field].trim();
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)) {
    throw httpError(400, 'customer.email must be a valid email address');
  }
  customer.email = customer.email.toLowerCase();
  if (input.address !== undefined) {
    if (typeof input.address !== 'string') throw httpError(400, 'customer.address must be a string');
    customer.address = input.address.trim();
  }
  return customer;
}

function validateItems(items, allowEmpty = false) {
  if (!Array.isArray(items) || items.length > 100 || (!allowEmpty && items.length === 0)) {
    throw httpError(400, allowEmpty ? 'items must be an array of at most 100 entries' : 'items must contain 1 to 100 entries');
  }

  const quantities = new Map();
  for (const item of items) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw httpError(400, 'Each item must include productId and quantity');
    }
    const productId = mongoObjectId(item.productId);
    const quantity = validateQuantity(item.quantity);
    const total = (quantities.get(productId) || 0) + quantity;
    if (total > 99) throw httpError(400, 'Item quantity cannot exceed 99');
    quantities.set(productId, total);
  }

  return [...quantities.entries()]
    .map(([productId, quantity]) => ({ productId, quantity }))
    .sort((a, b) => a.productId.localeCompare(b.productId));
}

function validateIdempotencyKey(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9._:-]{8,128}$/.test(value)) {
    throw httpError(400, 'A valid Idempotency-Key header is required');
  }
  return value;
}

function validateOrderLimit(value) {
  const limit = value === undefined ? 50 : Number(value);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw httpError(400, 'limit must be an integer from 1 to 100');
  }
  return limit;
}

function parsePagination(query, defaultLimit = 10) {
  const page = query.page === undefined ? 1 : Number(query.page);
  const limit = query.limit === undefined ? defaultLimit : Number(query.limit);
  if (!Number.isInteger(page) || page < 1) {
    throw httpError(400, 'page must be a positive integer');
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw httpError(400, 'limit must be an integer from 1 to 100');
  }
  return { page, limit, skip: (page - 1) * limit };
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function validateOrderStatus(value) {
  if (!['pending', 'accepted', 'delivered'].includes(value)) {
    throw httpError(400, 'status must be pending, accepted, or delivered');
  }
  return value;
}

function validateRazorpayCallback(input) {
  const body = input && typeof input === 'object' ? input : {};
  const razorpayOrderId = typeof body.razorpay_order_id === 'string' ? body.razorpay_order_id : '';
  const paymentId = typeof body.razorpay_payment_id === 'string' ? body.razorpay_payment_id : '';
  const signature = typeof body.razorpay_signature === 'string' ? body.razorpay_signature : '';
  if (!razorpayOrderId || !paymentId || !/^[a-f\d]{64}$/i.test(signature)) {
    throw httpError(400, 'Razorpay verification fields are required');
  }
  return { razorpayOrderId, paymentId, signature };
}

function toMinorUnits(amount) {
  const value = Math.round(amount * 100);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw httpError(400, 'Order amount is invalid');
  }
  return value;
}

module.exports = {
  httpError,
  mongoObjectId,
  validateQuantity,
  validateCredentials,
  validatePhoneNumber,
  validateSavedAddresses,
  validateProductInput,
  validateProductUpdate,
  validateCustomer,
  validateItems,
  validateIdempotencyKey,
  validateOrderLimit,
  parsePagination,
  escapeRegex,
  validateOrderStatus,
  validateRazorpayCallback,
  toMinorUnits,
};
