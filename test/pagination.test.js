const test = require("node:test");
const assert = require("node:assert/strict");
const { parsePagination, escapeRegex } = require("../src/utils/validation");

test("parses bounded server-side pagination values", () => {
  assert.deepEqual(parsePagination({}), {
    page: 1,
    limit: 10,
    skip: 0,
  });
  assert.deepEqual(parsePagination({ page: "3", limit: "25" }), {
    page: 3,
    limit: 25,
    skip: 50,
  });
  assert.deepEqual(parsePagination({}, 50), {
    page: 1,
    limit: 50,
    skip: 0,
  });
});

test("rejects invalid pagination values and escapes search regex syntax", () => {
  assert.throws(() => parsePagination({ page: "0" }), { status: 400 });
  assert.throws(() => parsePagination({ page: "1.5" }), { status: 400 });
  assert.throws(() => parsePagination({ limit: "101" }), { status: 400 });
  assert.equal(new RegExp(escapeRegex("chair.*")).test("chair123"), false);
  assert.equal(new RegExp(escapeRegex("chair.*")).test("chair.*"), true);
});
