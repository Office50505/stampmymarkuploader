import assert from "node:assert/strict";
import test from "node:test";
import { makeCodOrder, normalizeIndianPhone, parseCodCart } from "../app/lib/cod-order.server";

const cart = { cartToken: "abc12345:xyz", totalCents: 79900, items: [{ variantId: "68226247295280", quantity: 1, properties: { _stampmymark_upload_id: "upload-123", Notes: "Logo center mein" } }] };

test("COD cart accepts only bounded variant, quantity, and total values", () => {
  assert.equal(parseCodCart(cart)?.items[0].properties[1].value, "Logo center mein");
  assert.equal(parseCodCart({ ...cart, items: [{ ...cart.items[0], quantity: 0 }] }), null);
  assert.equal(parseCodCart({ ...cart, items: [{ ...cart.items[0], variantId: "not-a-variant" }] }), null);
  assert.equal(parseCodCart({ ...cart, totalCents: -1 }), null);
});

test("COD order uses saved contact details and pending payment", () => {
  const parsed = parseCodCart(cart);
  assert.ok(parsed);
  const order = makeCodOrder({ id: "details-123", fullName: "Asha Rao", phone: "+91 9876543210", address1: "12 Market Road", city: "Bengaluru", province: "Karnataka", postalCode: "560001" }, parsed, 0);
  assert.equal(order.financialStatus, "PENDING");
  assert.equal(order.shippingAddress.countryCode, "IN");
  assert.equal(order.shippingAddress.phone, "+919876543210");
  assert.equal(order.lineItems[0].variantId, "gid://shopify/ProductVariant/68226247295280");
  assert.deepEqual(order.customAttributes[0], { key: "__smb_details_id", value: "details-123" });
});

test("phone is normalized for an Indian COD order", () => {
  assert.equal(normalizeIndianPhone("98765 43210"), "+919876543210");
  assert.equal(normalizeIndianPhone("+91 98765 43210"), "+919876543210");
  assert.equal(normalizeIndianPhone("123"), null);
});
