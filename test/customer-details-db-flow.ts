import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import prisma from "../app/db.server";
import { saveCustomerDetails } from "../app/lib/customer-details.server";

const rollback = Symbol("flow-test-rollback");
const shop = "flow-test.myshopify.com";
const cartToken = `flowtest_${randomUUID().replaceAll("-", "")}`;
const details = {
  postalCode: "560001",
  fullName: "Flow Test Customer",
  phone: "+91 9999999999",
  address1: "1 Test Road",
  city: "Bengaluru",
  province: "Karnataka",
  country: "India"
};

try {
  await prisma.$transaction(async (tx) => {
    const first = await saveCustomerDetails({ shop, cartToken, details, db: tx as never });
    const second = await saveCustomerDetails({
      shop, cartToken, details: { ...details, address1: "2 Test Road" }, db: tx as never
    });
    assert.equal(first.id, second.id, "repeat submit updates the same row");

    const saved = await tx.customerDetails.findUniqueOrThrow({
      where: { shop_cartToken: { shop, cartToken } }
    });
    assert.equal(saved.address1, "2 Test Road");

    await tx.customerDetails.updateMany({
      where: { id: saved.id, shop },
      data: { orderId: "123456789", orderName: "#FLOW-TEST", orderedAt: new Date() }
    });
    const linked = await tx.customerDetails.findUniqueOrThrow({ where: { id: saved.id } });
    assert.equal(linked.orderName, "#FLOW-TEST", "order webhook can link saved details");
    throw rollback;
  });
} catch (error) {
  if (error !== rollback) throw error;
}

const leftover = await prisma.customerDetails.count({ where: { shop, cartToken } });
assert.equal(leftover, 0, "test data was rolled back");
await prisma.$disconnect();
console.log("Database flow passed: save, update, order link, rollback.");
