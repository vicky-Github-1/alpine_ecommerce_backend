const crypto = require('node:crypto');
const { httpError, validateQuantity } = require('./validation');

const VALID_TRANSITIONS = { pending: 'accepted', accepted: 'delivered' };

function calculateItems(items) {
  if (!items.length) {
    throw httpError(400, 'Your cart is empty');
  }

  const snapshots = items.map(({ product, quantity }) => {
    if (!product || !product.inStock) {
      throw httpError(409, 'One or more products are out of stock');
    }
    validateQuantity(quantity);
    return {
      productId: product._id.toString(),
      name: product.name,
      price: product.price,
      quantity,
      images: product.images,
    };
  });

  const subtotal = snapshots.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const discount = items.reduce((sum, { product, quantity }) => (
    sum + Math.max(0, (product.originalPrice || 0) - product.price) * quantity
  ), 0);
  const shipping = subtotal === 0 || subtotal >= 4999 ? 0 : 199;
  return { items: snapshots, subtotal, discount, shipping, total: subtotal + shipping };
}

function canTransitionOrder(current, next) {
  return VALID_TRANSITIONS[current] === next;
}

function requestFingerprint(paymentMethod, customer, requestedItems) {
  return crypto.createHash('sha256').update(JSON.stringify({
    paymentMethod,
    customer,
    items: requestedItems === undefined ? null : requestedItems,
  })).digest('hex');
}

module.exports = { calculateItems, canTransitionOrder, requestFingerprint };
