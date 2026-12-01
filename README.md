# StampMyMark Shopify Uploader

Production-oriented custom Shopify app for StampMyMark.com that replaces the Uploadify product-page upload button with a StampMyMark-controlled uploader.

The flow is:

```text
Product page
-> server-rendered Upload Picture app block
-> customer selects file
-> app creates upload_id and DB record
-> browser uploads original file to the app backend
-> backend stores the original file in Bunny.net Storage
-> upload_id is attached to the Shopify cart line
-> normal Shopify checkout
-> orders/create webhook links the upload to the order
```

Uploads that never become orders remain visible in the embedded admin dashboard until the configured retention period expires.

## Stack

- Shopify React Router app template structure
- Shopify Theme App Extension app block
- Shopify app proxy for storefront upload endpoints
- Shopify Admin GraphQL-compatible embedded admin surface
- Shopify webhooks for order linking
- Node.js and TypeScript
- PostgreSQL via Prisma
- Bunny.net Storage through the server-side HTTP Storage API

## Important Paths

- Requirements: `STAMPMYMARK_SHOPIFY_UPLOADER_REQUIREMENTS.md`
- Prisma schema: `prisma/schema.prisma`
- Upload service: `app/lib/uploads.server.ts`
- Bunny.net storage service: `app/lib/storage.server.ts`
- Webhook service: `app/lib/webhooks.server.ts`
- Admin dashboard: `app/routes/app.uploads.tsx`
- Storefront app proxy routes: `app/routes/apps.stamp-upload.*.tsx`
- Delivery details endpoint: `app/routes/apps.stamp-upload.customer-details.tsx`
- Delivery details admin view: `app/routes/app.customer-details.tsx`
- Theme app block: `extensions/stamp-upload/blocks/upload-picture.liquid`
- Storefront JS enhancement: `extensions/stamp-upload/assets/stamp-upload.js`

## Local Setup

1. Install dependencies:

```bash
npm install
```

2. Copy environment variables:

```bash
cp .env.example .env
```

3. Fill in:

```text
SHOPIFY_API_KEY
SHOPIFY_API_SECRET
SHOPIFY_APP_URL
DATABASE_URL
BUNNY_STORAGE_ZONE
BUNNY_STORAGE_ACCESS_KEY
BUNNY_STORAGE_ENDPOINT
BUNNY_PULL_ZONE_URL
```

4. Generate Prisma client and run migrations:

```bash
npm run setup
```

5. Run the Shopify app locally:

```bash
npm run dev
```

## Shopify Configuration

The app is configured for:

- Embedded admin app
- App proxy at `/apps/stamp-upload`
- `orders/create` webhook
- `app/uninstalled` webhook
- Scopes:
  - `read_products`
  - `read_orders`

Before production deployment, replace placeholder values in `shopify.app.toml` or link the app with Shopify CLI:

```bash
npm run config:link
```

## Theme Installation

Deploy the app and extension:

```bash
npm run deploy
```

Then add the `Upload Picture` app block to the target product template in the Shopify theme editor.

The block renders the visible full-width blue Upload Picture button in Liquid. JavaScript only enhances the already-rendered button.

## Bunny.net Storage Requirements

Use a Bunny.net Storage Zone. The storage-zone password is kept server-side as `BUNNY_STORAGE_ACCESS_KEY` and is never exposed to the storefront.

Bunny upload requests are made by the app backend with the `AccessKey` header. Customers upload to the app through Shopify's app proxy, then the app forwards the original file to Bunny Storage.

Use the HTTP Storage endpoint for your Bunny region, for example:

```text
https://storage.bunnycdn.com
https://ny.storage.bunnycdn.com
https://sg.storage.bunnycdn.com
```

## Cleanup

## Customer delivery details

The StampMyBrand detail form sends its validated name, phone, PIN and address to
`POST /apps/stamp-upload/customer-details`. Shopify verifies the app proxy
signature, then the app upserts one PostgreSQL record per shop and cart token.
The response returns a record ID, which the theme saves in a private Shopify
cart attribute. On `orders/create`, the app links the record to the order using
that ID, falling back to the order's cart token. Staff can search saved records
in the embedded app at `/app/customer-details`.

The form still writes its existing cart attributes and browser session copy.
It does not complete until both the database and cart update succeed. Customer
shipping and payment details remain subject to Shopify checkout confirmation.

## Experimental COD order form

The product upsell can submit the already saved delivery details to the signed
`/apps/stamp-upload/cod-order` app proxy route. The route checks the cart against
live Shopify variant prices, verifies the uploaded logo belongs to that cart,
then creates a pending order with `orderCreate`. A database lock prevents a
second submission for the same cart. If Shopify's response is lost, the lock
stays pending for manual review so a retry cannot create a duplicate order.

This flow is off by default in both the app and theme. To trial it, first grant
the app `write_orders` and `write_app_proxy`, then reauthorize its offline session.
Set `SCOPES` to include both scopes in the app runtime. Then configure
`COD_SHOP_DOMAIN`, `COD_SHIPPING_INR`, `COD_ALLOWED_PRODUCT_HANDLES`, and
`COD_ORDER_FORM_ENABLED=true` in Railway. Only after verifying shipping, tax,
discount, inventory, and Shopify's checkout policy for this single-store app,
set `codEnabled` to `true` in the product theme snippet. Never send an Admin API
token to the theme. Prepaid customers continue through Shopify checkout.

The deployment start command runs `prisma migrate deploy`, which creates the
`CustomerDetails` table. Do not put `DATABASE_URL` or app credentials in theme
files. Run `npm test`, `npm run typecheck`, and `npm run build` before deploying.

Abandoned uploads expire after `UPLOAD_RETENTION_DAYS`, defaulting to 30.

Run cleanup on a schedule from your hosting provider:

```bash
npm run cleanup
```

If `UPLOAD_DELETE_EXPIRED_OBJECTS=true`, expired objects are deleted from Bunny Storage while metadata remains for audit.

## Verification Checklist

- Product page shows the server-rendered blue Upload Picture button without waiting for JS to create it.
- Valid file immediately creates a DB record and uploads to Bunny Storage.
- Invalid file type/size is rejected before upload.
- Progress and preview appear during upload.
- Add to Cart is disabled until upload completes.
- Cart line receives `_stampmymark_upload_id`.
- Order webhook marks the upload `ordered`.
- Non-checkout uploads remain visible as unordered/abandoned.
- Admin can filter, preview, and download files through authenticated app routes.
