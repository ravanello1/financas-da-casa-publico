BEGIN;

-- AlterTable
ALTER TABLE "entries" ADD COLUMN     "credit_statement_id" UUID;

-- AlterTable
ALTER TABLE "credit_cards" ADD COLUMN     "closing_day" SMALLINT;

-- AlterTable
ALTER TABLE "credit_installments" ADD COLUMN     "statement_id" UUID;

-- CreateTable
CREATE TABLE "credit_statements" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "credit_card_id" UUID NOT NULL,
    "year" SMALLINT NOT NULL,
    "month" SMALLINT NOT NULL,
    "closing_on" DATE NOT NULL,
    "due_on" DATE NOT NULL,
    "paid_at" TIMESTAMPTZ(6),
    "paid_amount" DECIMAL(14,2),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "credit_statements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "credit_statements_household_id_due_on_paid_at_idx" ON "credit_statements"("household_id", "due_on", "paid_at");

-- CreateIndex
CREATE UNIQUE INDEX "credit_statements_id_household_id_key" ON "credit_statements"("id", "household_id");

-- CreateIndex
CREATE UNIQUE INDEX "credit_statements_credit_card_id_year_month_key" ON "credit_statements"("credit_card_id", "year", "month");

-- CreateIndex
CREATE UNIQUE INDEX "entries_credit_statement_id_household_id_key" ON "entries"("credit_statement_id", "household_id");

-- CreateIndex
CREATE INDEX "credit_installments_statement_id_household_id_deleted_at_idx" ON "credit_installments"("statement_id", "household_id", "deleted_at");

-- AddForeignKey
ALTER TABLE "entries" ADD CONSTRAINT "entries_credit_statement_id_household_id_fkey" FOREIGN KEY ("credit_statement_id", "household_id") REFERENCES "credit_statements"("id", "household_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_installments" ADD CONSTRAINT "credit_installments_statement_id_household_id_fkey" FOREIGN KEY ("statement_id", "household_id") REFERENCES "credit_statements"("id", "household_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_statements" ADD CONSTRAINT "credit_statements_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_statements" ADD CONSTRAINT "credit_statements_credit_card_id_household_id_fkey" FOREIGN KEY ("credit_card_id", "household_id") REFERENCES "credit_cards"("id", "household_id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "credit_cards" ADD CONSTRAINT "credit_cards_closing_day_valid" CHECK ("closing_day" IS NULL OR "closing_day" BETWEEN 1 AND 31);
ALTER TABLE "credit_statements" ADD CONSTRAINT "credit_statements_valid_cycle" CHECK (
    "year" BETWEEN 1900 AND 2100 AND "month" BETWEEN 1 AND 12
    AND EXTRACT(YEAR FROM "closing_on") = "year" AND EXTRACT(MONTH FROM "closing_on") = "month"
    AND "due_on" = "closing_on" + 7 AND EXTRACT(YEAR FROM "due_on") <= 2100
    AND (("paid_at" IS NULL AND "paid_amount" IS NULL) OR ("paid_at" IS NOT NULL AND "paid_amount" IS NOT NULL AND "paid_amount" > 0))
);
ALTER TABLE "entries" ADD CONSTRAINT "entries_statement_payment_only" CHECK (
    "credit_statement_id" IS NULL OR ("kind" = 'EXPENSE' AND "money_source" = 'CASH' AND "credit_installment_id" IS NULL)
);

COMMIT;
