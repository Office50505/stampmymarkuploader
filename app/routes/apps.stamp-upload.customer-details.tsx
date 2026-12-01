import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { errorResponse, jsonResponse } from "../lib/http.server";
import { parseCartToken, parseCustomerDetails, saveCustomerDetails } from "../lib/customer-details.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const context = await authenticate.public.appProxy(request);
  const shop = context.session?.shop;
  if (!shop) return errorResponse("Shop could not be verified.", 401);
  if (Number(request.headers.get("Content-Length") || 0) > 10_000) {
    return errorResponse("Details are too long.", 413);
  }

  const rawBody = await request.text();
  if (rawBody.length > 10_000) return errorResponse("Details are too long.", 413);
  const body = (() => {
    try { return JSON.parse(rawBody); } catch { return null; }
  })();
  const cartToken = parseCartToken(body?.cartToken);
  const details = parseCustomerDetails(body?.details);
  if (!cartToken || !details) return errorResponse("Enter valid delivery details.", 422);

  const saved = await saveCustomerDetails({ shop, cartToken, details });
  return jsonResponse({ ok: true, id: saved.id }, {
    headers: { "Cache-Control": "no-store" }
  });
};
