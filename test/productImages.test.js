const test = require('node:test');
const assert = require('node:assert/strict');
const { validateProductInput } = require('../src/utils/validation');

const product = (overrides = {}) => ({
  name: 'Test product',
  category: 'Home',
  description: 'A test product.',
  price: 100,
  images: ['https://res.cloudinary.com/demo/image/upload/test.webp'],
  ...overrides,
});

test('accepts Cloudinary image URLs and the Alpine placeholder', () => {
  assert.deepEqual(
    validateProductInput(product({ images: ['/images/product-placeholder.svg'] })).images,
    ['/images/product-placeholder.svg'],
  );
  assert.equal(
    validateProductInput(product()).images[0],
    'https://res.cloudinary.com/demo/image/upload/test.webp',
  );
});

test('rejects insecure, malformed, or excessive product image URLs', () => {
  assert.throws(
    () => validateProductInput(product({ images: ['http://example.com/image.jpg'] })),
    { status: 400 },
  );
  assert.throws(
    () => validateProductInput(product({ images: ['javascript:alert(1)'] })),
    { status: 400 },
  );
  assert.throws(
    () => validateProductInput(product({ images: Array(9).fill('/images/product-placeholder.svg') })),
    { status: 400 },
  );
});
