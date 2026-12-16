BEGIN;

-- AlterTable
ALTER TABLE "entries" ADD COLUMN     "credit_installment_id" UUID;

-- CreateTable
CREATE TABLE "credit_purchases" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "payment_method_id" UUID NOT NULL,
    "credit_card_id" UUID NOT NULL,
    "description" VARCHAR(300) NOT NULL,
    "purchased_on" DATE NOT NULL,
    "category_name" VARCHAR(100) NOT NULL,
    "category_normalized_name" VARCHAR(100) NOT NULL,
    "installment_amount" DECIMAL(14,2) NOT NULL,
    "installment_count" SMALLINT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "credit_purchases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "credit_cards" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "bank_name" VARCHAR(100) NOT NULL,
    "name" VARCHAR(100),
    "limit" DECIMAL(14,2) NOT NULL,
    "color" CHAR(7) NOT NULL DEFAULT '#8A05BE',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "credit_cards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "credit_installments" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "purchase_id" UUID NOT NULL,
    "number" SMALLINT NOT NULL,
    "year" SMALLINT NOT NULL,
    "month" SMALLINT NOT NULL,
    "paid_at" TIMESTAMPTZ(6),
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "credit_installments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "credit_purchases_household_id_created_at_idx" ON "credit_purchases"("household_id", "created_at");

-- CreateIndex
CREATE INDEX "credit_purchases_payment_method_id_household_id_idx" ON "credit_purchases"("payment_method_id", "household_id");

-- CreateIndex
CREATE INDEX "credit_purchases_credit_card_id_household_id_idx" ON "credit_purchases"("credit_card_id", "household_id");

-- CreateIndex
CREATE UNIQUE INDEX "credit_purchases_id_household_id_key" ON "credit_purchases"("id", "household_id");

-- CreateIndex
CREATE INDEX "credit_cards_household_id_active_bank_name_idx" ON "credit_cards"("household_id", "active", "bank_name");

-- CreateIndex
CREATE UNIQUE INDEX "credit_cards_id_household_id_key" ON "credit_cards"("id", "household_id");

-- CreateIndex
CREATE INDEX "credit_installments_household_id_year_month_deleted_at_idx" ON "credit_installments"("household_id", "year", "month", "deleted_at");

-- CreateIndex
CREATE INDEX "credit_installments_household_id_paid_at_deleted_at_purchas_idx" ON "credit_installments"("household_id", "paid_at", "deleted_at", "purchase_id");

-- CreateIndex
CREATE UNIQUE INDEX "credit_installments_id_household_id_key" ON "credit_installments"("id", "household_id");

-- CreateIndex
CREATE UNIQUE INDEX "credit_installments_purchase_id_number_key" ON "credit_installments"("purchase_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "credit_installments_purchase_id_year_month_key" ON "credit_installments"("purchase_id", "year", "month");

-- CreateIndex
CREATE UNIQUE INDEX "entries_credit_installment_id_household_id_key" ON "entries"("credit_installment_id", "household_id");

-- AddForeignKey
ALTER TABLE "entries" ADD CONSTRAINT "entries_credit_installment_id_household_id_fkey" FOREIGN KEY ("credit_installment_id", "household_id") REFERENCES "credit_installments"("id", "household_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_purchases" ADD CONSTRAINT "credit_purchases_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_purchases" ADD CONSTRAINT "credit_purchases_payment_method_id_household_id_fkey" FOREIGN KEY ("payment_method_id", "household_id") REFERENCES "payment_methods"("id", "household_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_purchases" ADD CONSTRAINT "credit_purchases_credit_card_id_household_id_fkey" FOREIGN KEY ("credit_card_id", "household_id") REFERENCES "credit_cards"("id", "household_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_cards" ADD CONSTRAINT "credit_cards_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_installments" ADD CONSTRAINT "credit_installments_purchase_id_household_id_fkey" FOREIGN KEY ("purchase_id", "household_id") REFERENCES "credit_purchases"("id", "household_id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "credit_cards" ADD CONSTRAINT "credit_cards_valid_terms" CHECK ("limit" > 0 AND "color" ~ '^#[0-9A-Fa-f]{6}$');
ALTER TABLE "credit_purchases" ADD CONSTRAINT "credit_purchases_valid_terms" CHECK ("installment_amount" > 0 AND "installment_count" BETWEEN 1 AND 120 AND "installment_amount" * "installment_count" <= 999999999999.99);
ALTER TABLE "credit_installments" ADD CONSTRAINT "credit_installments_valid_competence" CHECK ("number" BETWEEN 1 AND 120 AND "year" BETWEEN 1900 AND 2100 AND "month" BETWEEN 1 AND 12 AND ("deleted_at" IS NULL OR "paid_at" IS NULL));
ALTER TABLE "entries" ADD CONSTRAINT "entries_credit_expense_only" CHECK ("credit_installment_id" IS NULL OR ("kind" = 'EXPENSE' AND "money_source" = 'CASH'));

COMMIT;
