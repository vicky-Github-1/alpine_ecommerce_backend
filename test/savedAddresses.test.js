const test = require('node:test');
const assert = require('node:assert/strict');
const { validatePhoneNumber, validateSavedAddresses } = require('../src/utils/validation');

const address = (overrides = {}) => ({
  id: '550e8400-e29b-41d4-a716-446655440000',
  label: 'Home',
  city: 'Pune',
  isDefault: true,
  ...overrides,
});

test('validates and normalizes saved address fields', () => {
  const [result] = validateSavedAddresses([address({ city: ' Pune ' })]);
  assert.equal(result.city, 'Pune');
  assert.equal(result.isDefault, true);
});

test('validates and normalizes a user phone number', () => {
  assert.equal(validatePhoneNumber(' +91 9876543210 '), '+91 9876543210');
  assert.throws(() => validatePhoneNumber('abc'), { status: 400 });
});

test('marks the first address default when none is selected', () => {
  const [result] = validateSavedAddresses([address({ isDefault: false })]);
  assert.equal(result.isDefault, true);
});

test('rejects duplicate IDs, multiple defaults, and more than ten addresses', () => {
  assert.throws(
    () => validateSavedAddresses([address(), address()]),
    { status: 400 },
  );
  assert.throws(
    () => validateSavedAddresses([
      address(),
      address({ id: '550e8400-e29b-41d4-a716-446655440001' }),
    ]),
    { status: 400 },
  );
  assert.throws(
    () => validateSavedAddresses(
      Array.from({ length: 11 }, (_, index) =>
        address({ id: `address-id-${index}` }),
      ),
    ),
    { status: 400 },
  );
});
