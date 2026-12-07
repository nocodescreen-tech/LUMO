-- These fields are optional for historical payments and deposits, which did not capture a tender currency.
ALTER TABLE "ReceivablePayments"
  ADD COLUMN IF NOT EXISTS "tenderCurrency" varchar(3),
  ADD COLUMN IF NOT EXISTS "tenderAmount" numeric(20,2),
  ADD COLUMN IF NOT EXISTS "tenderRate" numeric(20,6);
ALTER TABLE "ReceivablePayments" ADD CONSTRAINT receivable_tender_values CHECK (
  ("tenderCurrency" IS NULL AND "tenderAmount" IS NULL AND "tenderRate" IS NULL)
  OR ("tenderCurrency" IS NOT NULL AND "tenderCurrency" IN ('USD','CDF') AND
      "tenderAmount" IS NOT NULL AND "tenderAmount" > 0 AND "tenderRate" IS NOT NULL AND "tenderRate" > 0)
);
