-- Payment methods are now CASH and BANKAK only.
-- Historical CARD/TRANSFER records are mapped to BANKAK (dev/test data).
CREATE TYPE "PaymentMethod_new" AS ENUM ('CASH', 'BANKAK');
ALTER TABLE "Invoice" ALTER COLUMN "paymentMethod" TYPE "PaymentMethod_new"
  USING (CASE WHEN "paymentMethod"::text IN ('CARD', 'TRANSFER') THEN 'BANKAK' ELSE "paymentMethod"::text END::"PaymentMethod_new");
ALTER TABLE "Payment" ALTER COLUMN "paymentMethod" TYPE "PaymentMethod_new"
  USING (CASE WHEN "paymentMethod"::text IN ('CARD', 'TRANSFER') THEN 'BANKAK' ELSE "paymentMethod"::text END::"PaymentMethod_new");
DROP TYPE "PaymentMethod";
ALTER TYPE "PaymentMethod_new" RENAME TO "PaymentMethod";
