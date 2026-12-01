import type { ActionFunctionArgs } from "react-router";
import prisma from "../db.server";
import { authenticate, unauthenticated } from "../shopify.server";
import { errorResponse, jsonResponse } from "../lib/http.server";
import { COD_VARIANTS, ORDER_CREATE, codSettings, getCodDetails, makeCodOrder, normalizeIndianPhone, parseCodCart } from "../lib/cod-order.server";

type Variant = { id: string; price: string; availableForSale: boolean; product: { handle: string } } | null;

export const action = async ({ request }: ActionFunctionArgs) => {
  const context = await authenticate.public.appProxy(request);
  const shop = context.session?.shop;
  if (!shop) return errorResponse("Store could not be verified.", 401);
  const settings = codSettings();
  if (!settings) return errorResponse("COD orders are not enabled yet.", 503);
  if (shop !== settings.shop) return errorResponse("COD is unavailable for this store.", 403);
  if (Number(request.headers.get("Content-Length") || 0) > 15_000) return errorResponse("Cart is too large.", 413);
  const bodyText = await request.text();
  if (bodyText.length > 15_000) return errorResponse("Cart is too large.", 413);
  const cart = parseCodCart((() => { try { return JSON.parse(bodyText); } catch { return null; } })());
  if (!cart) return errorResponse("Cart could not be verified.", 422);
  const details = await getCodDetails(shop, cart.cartToken);
  if (!details) return errorResponse("Delivery details are missing.", 422);
  if (!normalizeIndianPhone(details.phone)) return errorResponse("A valid Indian phone number is required.", 422);
  if (details.orderId) return jsonResponse({ ok: true, orderName: details.orderName, alreadyPlaced: true });
  if (details.codStatus === "pending") return errorResponse("Order is already being processed. Please contact us before trying again.", 409);

  const { admin } = await unauthenticated.admin(shop);
  const ids = [...new Set(cart.items.map((item) => `gid://shopify/ProductVariant/${item.variantId}`))];
  const variantResponse = await admin.graphql(COD_VARIANTS, { variables: { ids } });
  const variantJson = await variantResponse.json() as { data?: { shop?: { currencyCode: string }; nodes?: Variant[] }; errors?: unknown };
  if (variantJson.errors || variantJson.data?.shop?.currencyCode !== "INR") return errorResponse("COD pricing is unavailable.", 503);
  const variants = new Map((variantJson.data?.nodes || []).filter(Boolean).map((variant) => [variant!.id, variant!]));
  let subtotalCents = 0;
  let stampItems = 0;
  const nonShippingVariantIds = new Set<string>();
  for (const item of cart.items) {
    const variant = variants.get(`gid://shopify/ProductVariant/${item.variantId}`);
    if (!variant || !variant.availableForSale || !settings.handles.has(variant.product.handle)) return errorResponse("An item is unavailable for COD.", 422);
    subtotalCents += Math.round(Number(variant.price) * 100) * item.quantity;
    if (variant.product.handle === "priority-processing") nonShippingVariantIds.add(item.variantId);
    if (variant.product.handle === "permanent-stamp") {
      stampItems += 1;
      const uploadId = item.properties.find((property) => property.name === "_stampmymark_upload_id")?.value;
      if (!uploadId || !await prisma.upload.findFirst({ where: { shop, cartToken: cart.cartToken, uploadId, status: { in: ["cart", "uploaded"] } }, select: { id: true } })) {
        return errorResponse("Logo upload could not be verified.", 422);
      }
    }
  }
  if (!stampItems) return errorResponse("Stamp is missing from the cart.", 422);
  if (!Number.isSafeInteger(subtotalCents) || subtotalCents !== cart.totalCents) return errorResponse("Cart price changed. Please refresh and try again.", 409);
  const claimed = await prisma.customerDetails.updateMany({
    where: { id: details.id, shop, orderId: null, codStatus: null },
    data: { codStatus: "pending", codStartedAt: new Date() }
  });
  if (!claimed.count) return errorResponse("Order is already being processed.", 409);

  try {
    const order = makeCodOrder(details, cart, settings.shippingCents, nonShippingVariantIds);
    const response = await admin.graphql(ORDER_CREATE, { variables: { order, options: { inventoryBehaviour: "DECREMENT_OBEYING_POLICY", sendReceipt: false } } });
    const result = await response.json() as { data?: { orderCreate?: { userErrors?: { message: string }[]; order?: { id: string; name: string; displayFinancialStatus: string; totalPriceSet: { shopMoney: { amount: string; currencyCode: string } } } } }; errors?: unknown };
    const created = result.data?.orderCreate?.order;
    if (!created) {
      await prisma.customerDetails.update({ where: { id: details.id }, data: { codStatus: null, codStartedAt: null } });
      return errorResponse("Order could not be placed. Please use regular checkout or contact us.", 422);
    }
    await prisma.customerDetails.update({ where: { id: details.id }, data: { orderId: created.id.split("/").pop(), orderName: created.name, orderedAt: new Date(), codStatus: "created" } });
    return jsonResponse({ ok: true, orderName: created.name, total: created.totalPriceSet.shopMoney });
  } catch (error) {
    // Keep the pending lock: Shopify might have created the order before the connection failed.
    console.error("COD order result requires review", { shop, detailsId: details.id, error });
    return errorResponse("Order status is being checked. Please contact us before trying again.", 503);
  }
};
