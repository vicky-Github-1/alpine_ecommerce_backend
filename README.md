# Alpine Technologies Shop API

Standalone Node.js, Express, and MongoDB backend for the React shop. Run all commands from `backend/`.

## Setup

1. Use Node.js 20.19.0 or newer and MongoDB.
2. Copy `.env.example` to `.env` in this directory and set `MONGODB_URI`, `JWT_SECRET`, and `FRONTEND_URL` (the exact frontend origin, such as `http://localhost:5173`). To upload product images, also set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` from your Cloudinary account. Keep these values only in backend environment configuration; never put the API secret in frontend code or Postman requests.
3. Install dependencies:

   ```sh
   npm install
   ```

4. Start the API and add the initial products when needed:

   ```sh
   npm run seed
   npm run dev
   ```

   `npm run seed` reads `src/data/seed-products.json`, migrates legacy numeric product IDs and order references when present, replaces existing Unsplash product image URLs with the local Alpine placeholder, and adds missing products by name without overwriting product edits. Run it before starting the API after upgrading from numeric IDs. Seeding is not part of server startup. The API listens on port 4000 by default (`PORT` can override it), and `npm start` runs the server without the development watcher.

Registration always creates a customer; it never accepts a role from a public request. To grant admin access, register a user, then change that user's role to `admin` directly in MongoDB Compass or mongosh, for example: `db.users.updateOne({ email: "admin@example.com" }, { $set: { role: "admin" } })`. Sign out and back in to refresh the account display. Razorpay credentials are only needed for online payments. Do not commit `.env`.

## API conventions

- API base path: `/api`.
- JSON success responses use the resource envelopes documented below; errors use `{ "error": "..." }`.
- Browser requests that use authentication cookies must use `credentials: "include"`. CORS allows only `FRONTEND_URL`; requests with a different `Origin` are rejected for mutations.
- `POST /api/orders/cod` and `POST /api/orders/razorpay` require an `Idempotency-Key` header (8–128 letters, digits, `.`, `_`, `:`, or `-`). Keys are unique per customer across both create routes. Repeating a key with the same request returns the existing order/payment response; using it for different checkout details returns `409`. Keep the UUID unchanged for network retries or lost responses.
- The auth cookie is an httpOnly, `SameSite=Lax` JWT cookie, `Secure` in production, with a seven-day expiry and API issuer claim.
- Products use MongoDB-generated `_id` values. Product and order IDs are returned as strings.
- Prices and order totals are in the shop's currency units (INR); Razorpay `amount` is in paise.

## Authentication

### `POST /api/auth/register`

Request:

```json
{ "name": "Asha", "email": "asha@example.com", "password": "at-least-8-characters" }
```

Creates a customer, sets the auth cookie, returns `201 { "user": { "id", "name", "email", "role" } }`. Any `role` field in the request is ignored.

### `POST /api/auth/login`

Request: `{ "email": "asha@example.com", "password": "..." }`

Returns `{ "user": { "id", "name", "email", "role" } }` and sets the cookie.

### `POST /api/auth/logout`

Clears the cookie; returns `{ "message": "Logged out" }`.

### `GET /api/auth/me`

Requires the auth cookie; returns `{ "user": { "id", "name", "email", "role" } }`.

Authentication endpoints are rate-limited. Passwords are bcrypt-hashed and never returned.

## Products

- `GET /api/products` — public; returns `{ "products": Product[] }`.
- `GET /api/products/:id` — public; returns `{ "product": Product }`.
- `POST /api/products` — admin only; accepts product details without an ID as JSON or `multipart/form-data`. For multipart requests, add one or more files using the `images` field; each uploaded image is stored in Cloudinary and the returned secure URLs are saved on the product. MongoDB creates `_id` and the API returns `201 { "product": Product }`.
- `PATCH /api/products/:id` — admin only; accepts product updates as JSON or `multipart/form-data`. Uploading any files in the `images` field replaces the product's image list with the new Cloudinary URLs. If no files are uploaded and `images` is omitted, existing images remain unchanged. You may instead provide `images` as a JSON-encoded string array to replace the list without uploading.
- `DELETE /api/products/:id` — admin only; returns `{ "message": "Product deleted" }`.

Product image uploads accept up to 8 JPG, PNG, WEBP, or AVIF images per request, with a 5 MB limit per image. Example Postman `POST /api/products` form-data fields: `name` (text), `category` (text), `price` (text/number), `originalPrice` (text/number), `description` (text), `inStock` (`true`/`false`), `specifications` (JSON text such as `["Ceramic","24 cm"]`), `faqs` (JSON text such as `[{"question":"Q?","answer":"A."}]`), and `images` (File; repeat the key for multiple images). Keep the admin login cookie in Postman's cookie jar. Image uploads return `503` until the Cloudinary environment variables are configured.

The public product shape is `{ _id, name, category, price, originalPrice, rating, reviews, badge, description, images, inStock, specifications, faqs }`. Create requests are validated and only product details are stored/returned. Order prices always come from the current database product, not client input.

## Customer cart

All cart routes require an authenticated customer. Cart responses use `{ "items": CartItem[] }`, where each item is `{ "productId": "MongoDB product _id", "quantity": number, "product": { ...current product summary } }`.

- `GET /api/cart` — read current items.
- `POST /api/cart/items` — add quantity: `{ "productId": "MongoDB product _id", "quantity": 2 }`.
- `PATCH /api/cart/items/:productId` — set quantity: `{ "quantity": 3 }`.
- `DELETE /api/cart/items/:productId` — remove one product.
- `POST /api/cart/merge` — merge guest items: `{ "items": [{ "productId": "MongoDB product _id", "quantity": 1 }] }`.

Quantities must be integers from 1 to 99. Out-of-stock products cannot be added or merged.

## Orders and checkout

All order routes require an authenticated customer except the admin-only status route. Checkout requests send the existing `CustomerDetails` object as `customer`:

```json
{
  "customer": {
    "name": "Asha Sharma",
    "email": "asha@example.com",
    "phone": "+91 9876543210",
    "houseBuilding": "Flat 4B",
    "street": "MG Road",
    "area": "Indiranagar",
    "city": "Bengaluru",
    "state": "Karnataka",
    "postalCode": "560038",
    "country": "India",
    "address": "Optional combined address"
  }
}
```

- Both checkout POST routes accept `{ "customer": CustomerDetails, "items"?: [{ "productId": "MongoDB product _id", "quantity": number }] }`. Omit `items` to check out the authenticated user's database cart. Provide `items` for Buy Now; the array must contain 1–100 entries and quantities are validated (including duplicate IDs). Product existence, stock, and price are always looked up in MongoDB; client-supplied prices are ignored.
- `GET /api/orders` — returns `{ "orders": Order[] }` for the authenticated customer only.
- `GET /api/orders/admin?page=1&limit=10&search=...&status=...&paymentStatus=...&method=...` — admin-only paginated order list with matching totals and collected amount. Limit is 1–100.
- `GET /api/products/admin?page=1&limit=10&search=...&category=...&stock=...&sort=...` — admin-only paginated product list and available category names.
- `GET /api/products/admin/categories?page=1&limit=10&search=...&sortBy=name&sortOrder=asc` — admin-only paginated category aggregates.
- `PATCH /api/products/categories/:category` — admin-only category rename; body is `{ "name": "New category" }`.
- `GET /api/customers?page=1&limit=10&search=...&sortBy=lastOrderAt&sortOrder=desc` — admin-only paginated customers with aggregate order totals.
- `GET /api/dashboard/admin` — admin-only dashboard statistics, the five latest orders, and the five most recently registered customers.
- `POST /api/orders/cod` — creates a COD order. Returns `201 { "order": Order }`. A database-cart checkout clears the cart only after order creation succeeds; a Buy Now order leaves it unchanged.
- `POST /api/orders/razorpay` — creates an online-payment order. Requires `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`. Returns `201`:

  ```json
  {
    "order": {
      "id": "MongoDB order id",
      "reference": "ALP-YYMMDD-XXXXXXXX",
      "createdAt": "ISO date",
      "customer": {},
      "items": [{ "productId": "MongoDB product _id", "name": "Product", "price": 499, "quantity": 1, "images": [] }],
      "subtotal": 499,
      "discount": 0,
      "shipping": 0,
      "total": 499,
      "status": "pending",
      "paymentMethod": "online",
      "demoPayment": false,
      "paymentId": null,
      "payment": {
        "platform": "Razorpay",
        "status": "created",
        "transactionId": null,
        "currency": "INR"
      }
    },
    "orderId": "MongoDB order id",
    "razorpayOrderId": "order_...",
    "amount": 49900,
    "currency": "INR",
    "keyId": "rzp_..."
  }
  ```

  `amount` is the provider-calculated total in paise. Use `keyId`, `amount`, `currency`, and `razorpayOrderId` to open Razorpay Checkout. Keep `orderId` for the server verification URL. The `order` object contains the confirmation-ready reference, delivery customer, item snapshots, totals, delivery `status`, and payment fields.

- `POST /api/orders/:id/razorpay/verify` — after Razorpay Checkout returns its callback, send the complete callback body:

  ```json
  {
    "razorpay_order_id": "order_...",
    "razorpay_payment_id": "pay_...",
    "razorpay_signature": "64-character-hex-signature"
  }
  ```

  Returns `{ "order": Order }` only after the backend verifies the Razorpay HMAC and confirms the matching amount, currency, and captured status with Razorpay. If the gateway reports `authorized`, the backend attempts capture before marking it paid. It records the transaction ID and sets payment status to `paid`. For a database-cart checkout it then clears the cart only if it has not changed since order creation; Buy Now orders never clear the database cart. A browser callback by itself never marks an order paid.

- `POST /api/orders/:id/razorpay/failure` — call this when Razorpay reports `payment.failed`; no body is required. It returns `{ "order": Order }` with payment status `failed`, without marking the order paid or clearing the cart. The route is owner-authenticated and idempotent; a late failure callback does not overwrite a verified `paid` order.
- After a payment failure or cancellation, rotate the idempotency key before starting a new checkout attempt. A repeated request with the old key returns its existing failed/cancelled result; a new key starts a new payment order. Repeating a successful attempt with its original key returns the same order and payment result rather than creating a duplicate. Cart-based orders also enforce a unique paid order per cart revision.

- `POST /api/orders/:id/cancel` — cancel an unpaid Razorpay order; returns `{ "order": Order }`. This does not clear the cart. Failed or dismissed checkout likewise must not clear the cart.
- `PATCH /api/orders/:id/status` — admin only; request `{ "status": "accepted" }` or `{ "status": "delivered" }`; only `pending -> accepted -> delivered` is permitted. Returns `{ "order": Order }`.

Order delivery status is exactly `pending`, `accepted`, or `delivered`. Payment status is separate: COD uses `pending`; Razorpay uses `created`, `failed`, `paid`, or `cancelled`. Every order response is scoped to its owning customer unless accessed by an administrator through the status endpoint.
