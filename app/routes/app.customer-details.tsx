import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Form, useLoaderData, useRevalidator } from "react-router";
import { TitleBar } from "@shopify/app-bridge-react";
import prisma from "../db.server";
import { authenticate } from "../shopify.server";

export const headers: HeadersFunction = () => ({ "Cache-Control": "no-store" });

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const query = (new URL(request.url).searchParams.get("q") || "").trim().slice(0, 80);
  const rows = await prisma.customerDetails.findMany({
    where: {
      shop: session.shop,
      ...(query ? { OR: [
        { fullName: { contains: query, mode: "insensitive" as const } },
        { phone: { contains: query } },
        { postalCode: { contains: query } },
        { orderName: { contains: query, mode: "insensitive" as const } }
      ] } : {})
    },
    orderBy: { updatedAt: "desc" },
    take: 100
  });
  return { query, rows: rows.map((row) => ({
    id: row.id,
    fullName: row.fullName,
    phone: row.phone,
    address: [row.address1, row.city, row.province, row.postalCode, row.country].join(", "),
    orderName: row.orderName,
    orderId: row.orderId,
    updatedAt: row.updatedAt.toISOString()
  })) };
};

export default function CustomerDetailsPage() {
  const { query, rows } = useLoaderData<typeof loader>();
  const revalidator = useRevalidator();
  const refreshing = revalidator.state === "loading";
  return (
    <s-page>
      <TitleBar title="Customer delivery details" />
      <s-section heading="Saved delivery details">
        <p>Details customer form submit karte hi save hoti hain. Order complete hone par order number link ho jata hai.</p>
        <Form method="get" style={{ display: "flex", gap: 8, margin: "16px 0" }}>
          <input aria-label="Search details" defaultValue={query} name="q" placeholder="Name, phone, PIN ya order number" style={{ flex: 1, padding: 10 }} />
          <button type="submit">Search</button>
          <button type="button" onClick={() => revalidator.revalidate()} disabled={refreshing} aria-busy={refreshing}>
            {refreshing ? "Refreshing…" : "Refresh"}
          </button>
        </Form>
        {rows.length ? (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
              <thead><tr><th>Saved</th><th>Name</th><th>Phone</th><th>Delivery address</th><th>Order</th></tr></thead>
              <tbody>{rows.map((row) => (
                <tr key={row.id}>
                  <td>{new Date(row.updatedAt).toLocaleString("en-IN")}</td>
                  <td>{row.fullName}</td>
                  <td>{row.phone}</td>
                  <td>{row.address}</td>
                  <td>{row.orderName || "Checkout pending"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <p>No saved details found.</p>}
      </s-section>
    </s-page>
  );
}
