import prisma from "~/db.server";
import { parseCartToken } from "./customer-details.server";

export type CodCartItem = {
  variantId: string;
  quantity: number;
  properties: { name: string; value: string }[];
};

export const ORDER_CREATE = `#graphql
  mutation CreateCodOrder($order: OrderCreateOrderInput!, $options: OrderCreateOptionsInput) {
    orderCreate(order: $order, options: $options) {
      userErrors { field message }
      order { id name displayFinancialStatus totalPriceSet { shopMoney { amount currencyCode } } }
    }
  }
`;

export const COD_VARIANTS = `#graphql
  query CodVariants($ids: [ID!]!) {
    shop { currencyCode }
    nodes(ids: $ids) {
      ... on ProductVariant {
        id
        price
        availableForSale
        product { handle }
      }
    }
  }
`;

const clean = (value: unknown, length: number) =>
  typeof value === "string" ? value.trim().slice(0, length) : "";

export function parseCodCart(input: unknown): { cartToken: string; items: CodCartItem[]; totalCents: number } | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const body = input as Record<string, unknown>;
  const cartToken = parseCartToken(body.cartToken);
  if (!cartToken || !Array.isArray(body.items) || body.items.length < 1 || body.items.length > 12) return null;
  if (!Number.isSafeInteger(body.totalCents) || (body.totalCents as number) < 0) return null;
  const items: CodCartItem[] = [];
  for (const raw of body.items) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const item = raw as Record<string, unknown>;
    const variantId = clean(item.variantId, 20);
    if (!/^\d{8,20}$/.test(variantId) || !Number.isInteger(item.quantity) || (item.quantity as number) < 1 || (item.quantity as number) > 20) return null;
    const properties = item.properties && typeof item.properties === "object" && !Array.isArray(item.properties)
      ? Object.entries(item.properties).filter(([name, value]) => name.length <= 80 && typeof value === "string" && value.length <= 1000).slice(0, 20).map(([name, value]) => ({ name, value: value as string }))
      : [];
    items.push({ variantId, quantity: item.quantity as number, properties });
  }
  return { cartToken, items, totalCents: body.totalCents as number };
}

export function codSettings() {
  const shipping = process.env.COD_SHIPPING_INR;
  const handles = process.env.COD_ALLOWED_PRODUCT_HANDLES;
  const shop = process.env.COD_SHOP_DOMAIN;
  if (process.env.COD_ORDER_FORM_ENABLED !== "true" || !shipping || !/^\d+(\.\d{1,2})?$/.test(shipping) || !handles || !shop) return null;
  return { shop, shippingCents: Math.round(Number(shipping) * 100), handles: new Set(handles.split(",").map((handle) => handle.trim()).filter(Boolean)) };
}

export function normalizeIndianPhone(value: string): string | null {
  const digits = value.replace(/\D/g, "");
  if (/^[6-9]\d{9}$/.test(digits)) return `+91${digits}`;
  if (/^91[6-9]\d{9}$/.test(digits)) return `+${digits}`;
  return null;
}

export function makeCodOrder(details: {
  id: string; fullName: string; phone: string; address1: string; city: string; province: string; postalCode: string;
}, cart: ReturnType<typeof parseCodCart> & {}, shippingCents: number, nonShippingVariantIds = new Set<string>()) {
  const name = details.fullName.trim().split(/\s+/);
  const firstName = name.shift() || "";
  const lastName = name.join(" ") || firstName;
  const phone = normalizeIndianPhone(details.phone);
  if (!phone) throw new Error("Invalid Indian phone number");
  return {
    currency: "INR",
    financialStatus: "PENDING",
    phone,
    shippingAddress: { firstName, lastName, phone, address1: details.address1, city: details.city, province: details.province, zip: details.postalCode, countryCode: "IN" },
    lineItems: cart.items.map((item) => ({
      variantId: `gid://shopify/ProductVariant/${item.variantId}`,
      quantity: item.quantity,
      requiresShipping: !nonShippingVariantIds.has(item.variantId),
      properties: item.properties
    })),
    shippingLines: [{ title: "COD delivery", priceSet: { shopMoney: { amount: (shippingCents / 100).toFixed(2), currencyCode: "INR" } } }],
    customAttributes: [{ key: "__smb_details_id", value: details.id }, { key: "Payment method", value: "Cash on Delivery" }],
    tags: ["COD", "StampMyBrand form"],
    note: "Cash on Delivery order from StampMyBrand product form. Collect payment on delivery."
  };
}

export async function getCodDetails(shop: string, cartToken: string) {
  return prisma.customerDetails.findUnique({ where: { shop_cartToken: { shop, cartToken } } });
}
