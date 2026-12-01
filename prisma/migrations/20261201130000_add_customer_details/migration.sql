CREATE TABLE "CustomerDetails" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "cartToken" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "address1" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "province" TEXT NOT NULL,
    "postalCode" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "orderId" TEXT,
    "orderName" TEXT,
    "orderedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CustomerDetails_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CustomerDetails_shop_cartToken_key" ON "CustomerDetails"("shop", "cartToken");
CREATE INDEX "CustomerDetails_shop_orderId_idx" ON "CustomerDetails"("shop", "orderId");
CREATE INDEX "CustomerDetails_shop_createdAt_idx" ON "CustomerDetails"("shop", "createdAt");
