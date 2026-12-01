import prisma from "~/db.server";

export type CustomerDetailsInput = {
  postalCode: string;
  fullName: string;
  phone: string;
  address1: string;
  city: string;
  province: string;
  country: string;
};

const clean = (value: unknown, maxLength: number) =>
  typeof value === "string"
    ? value.normalize("NFKC").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLength)
    : "";

export function parseCustomerDetails(value: unknown): CustomerDetailsInput | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const details = {
    postalCode: clean(input.postalCode, 6),
    fullName: clean(input.fullName, 120),
    phone: clean(input.phone, 20),
    address1: clean(input.address1, 250),
    city: clean(input.city, 100),
    province: clean(input.province, 100),
    country: clean(input.country, 60)
  };
  if (!/^\d{6}$/.test(details.postalCode)
    || details.fullName.length < 2
    || !/^[+\d()\s-]{7,20}$/.test(details.phone)
    || !details.address1 || !details.city || !details.province
    || details.country.toLowerCase() !== "india") return null;
  return details;
}

export function parseCartToken(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 4096) return null;
  const raw = value.trim();
  const keyMarker = raw.indexOf("?key=");
  const token = keyMarker >= 0 ? raw.slice(0, keyMarker) : raw;
  return token && !token.startsWith("?") && token.length <= 1024 && !/[\u0000-\u001f\u007f]/.test(token)
    ? token
    : null;
}

type DetailsWriter = Pick<typeof prisma, "customerDetails">;

export async function saveCustomerDetails({
  shop, cartToken, details, db = prisma
}: {
  shop: string;
  cartToken: string;
  details: CustomerDetailsInput;
  db?: DetailsWriter;
}) {
  return db.customerDetails.upsert({
    where: { shop_cartToken: { shop, cartToken } },
    create: { shop, cartToken, ...details },
    update: { ...details },
    select: { id: true }
  });
}

export function orderDetailsReference(payload: {
  note_attributes?: Array<{ name?: string; value?: string }>;
  cart_token?: string | null;
}) {
  const recordId = payload.note_attributes?.find((item) => item.name === "__smb_details_id")?.value;
  return {
    recordId: typeof recordId === "string" && /^[a-z0-9]{12,40}$/.test(recordId) ? recordId : null,
    cartToken: parseCartToken(payload.cart_token)
  };
}
