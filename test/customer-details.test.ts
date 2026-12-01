import assert from "node:assert/strict";
import test from "node:test";
import { orderDetailsReference, parseCartToken, parseCustomerDetails, saveCustomerDetails } from "../app/lib/customer-details.server";

const validDetails = {
  postalCode: "560001",
  fullName: "Asha Rao",
  phone: "+91 9876543210",
  address1: "12 Market Road",
  city: "Bengaluru",
  province: "Karnataka",
  country: "India"
};

test("accepts a complete Indian delivery address and rejects malformed input", () => {
  assert.deepEqual(parseCustomerDetails(validDetails), validDetails);
  assert.equal(parseCustomerDetails({ ...validDetails, postalCode: "123" }), null);
  assert.equal(parseCustomerDetails({ ...validDetails, phone: "abc" }), null);
  assert.equal(parseCustomerDetails({ ...validDetails, address1: "" }), null);
  assert.equal(parseCustomerDetails({ ...validDetails, country: "United States" }), null);
  assert.equal(parseCartToken("abc12345:xyz"), "abc12345:xyz");
  assert.equal(parseCartToken("Z2NwLXVzLWVhc3QxOjAxSkpOSEhDR05IM0tENlRBV0FDMktUWlBD?key=6184a46df0a4e29cbea6cf658ae903a6"), "Z2NwLXVzLWVhc3QxOjAxSkpOSEhDR05IM0tENlRBV0FDMktUWlBD");
  assert.equal(parseCartToken("?token=x"), null);
});

test("saves repeated submissions for one cart as one database record", async () => {
  const records = new Map<string, { id: string; details: typeof validDetails }>();
  const db = {
    customerDetails: {
      async upsert(args: { where: { shop_cartToken: { shop: string; cartToken: string } }; create: typeof validDetails; update: typeof validDetails }) {
        const key = `${args.where.shop_cartToken.shop}:${args.where.shop_cartToken.cartToken}`;
        const previous = records.get(key);
        const row = { id: previous?.id || "cmtestrecord1234567890", details: previous ? args.update : args.create };
        records.set(key, row);
        return { id: row.id };
      }
    }
  };
  const first = await saveCustomerDetails({ shop: "rumx2x-0f.myshopify.com", cartToken: "abc12345:xyz", details: validDetails, db: db as never });
  const second = await saveCustomerDetails({ shop: "rumx2x-0f.myshopify.com", cartToken: "abc12345:xyz", details: { ...validDetails, address1: "14 Market Road" }, db: db as never });
  assert.equal(first.id, second.id);
  assert.equal(records.size, 1);
  assert.equal(records.values().next().value?.details.address1, "14 Market Road");
});

test("links an order by its private details ID with cart token fallback", () => {
  assert.deepEqual(orderDetailsReference({
    note_attributes: [{ name: "__smb_details_id", value: "cmtestrecord1234567890" }],
    cart_token: "abc12345:xyz"
  }), { recordId: "cmtestrecord1234567890", cartToken: "abc12345:xyz" });
  assert.deepEqual(orderDetailsReference({ cart_token: "abc12345:xyz" }), { recordId: null, cartToken: "abc12345:xyz" });
});
