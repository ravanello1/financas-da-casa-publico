-- Existing months retain their calendar period until explicitly configured.
ALTER TABLE "months"
  ADD COLUMN "period_start" DATE,
  ADD COLUMN "period_end" DATE,
  ADD CONSTRAINT "months_financial_period_check" CHECK (
    ("period_start" IS NULL AND "period_end" IS NULL)
    OR ("period_start" IS NOT NULL AND "period_end" IS NOT NULL AND "period_end" >= "period_start")
  );
