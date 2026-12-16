BEGIN;

-- CreateEnum
CREATE TYPE "InboxItemStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DISMISSED');

-- CreateTable
CREATE TABLE "inbox_items" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "source" VARCHAR(40) NOT NULL,
    "external_id" VARCHAR(160) NOT NULL,
    "institution" VARCHAR(100) NOT NULL,
    "kind" VARCHAR(20) NOT NULL,
    "occurred_on" DATE NOT NULL,
    "description" VARCHAR(300) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "direction" VARCHAR(10) NOT NULL,
    "category" VARCHAR(100),
    "card_external_id" VARCHAR(160),
    "purchase_key" VARCHAR(160),
    "installment_number" SMALLINT,
    "installment_count" SMALLINT,
    "status" "InboxItemStatus" NOT NULL DEFAULT 'PENDING',
    "received_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMPTZ(6),

    CONSTRAINT "inbox_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inbox_cards" (
    "household_id" UUID NOT NULL,
    "source" VARCHAR(40) NOT NULL,
    "external_id" VARCHAR(160) NOT NULL,
    "bank_name" VARCHAR(100) NOT NULL,
    "name" VARCHAR(100),
    "limit" DECIMAL(14,2) NOT NULL,
    "closing_day" SMALLINT,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "inbox_cards_pkey" PRIMARY KEY ("household_id","source","external_id")
);

-- CreateTable
CREATE TABLE "inbox_tokens" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "label" VARCHAR(80) NOT NULL,
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),

    CONSTRAINT "inbox_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "inbox_items_household_id_status_occurred_on_idx" ON "inbox_items"("household_id", "status", "occurred_on");

-- CreateIndex
CREATE UNIQUE INDEX "inbox_items_household_id_source_external_id_key" ON "inbox_items"("household_id", "source", "external_id");

-- CreateIndex
CREATE UNIQUE INDEX "inbox_tokens_token_hash_key" ON "inbox_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "inbox_tokens_household_id_revoked_at_idx" ON "inbox_tokens"("household_id", "revoked_at");

-- AddForeignKey
ALTER TABLE "inbox_items" ADD CONSTRAINT "inbox_items_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inbox_cards" ADD CONSTRAINT "inbox_cards_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inbox_tokens" ADD CONSTRAINT "inbox_tokens_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inbox_tokens" ADD CONSTRAINT "inbox_tokens_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "inbox_items" ADD CONSTRAINT "inbox_items_kind_valid" CHECK ("kind" IN ('CASH', 'CARD_PURCHASE'));
ALTER TABLE "inbox_items" ADD CONSTRAINT "inbox_items_direction_valid" CHECK ("direction" IN ('INFLOW', 'OUTFLOW'));
ALTER TABLE "inbox_items" ADD CONSTRAINT "inbox_items_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "inbox_items" ADD CONSTRAINT "inbox_items_card_purchase_valid" CHECK ("kind" <> 'CARD_PURCHASE' OR ("card_external_id" IS NOT NULL AND "direction" = 'OUTFLOW'));
ALTER TABLE "inbox_items" ADD CONSTRAINT "inbox_items_installment_valid" CHECK (("installment_number" IS NULL AND "installment_count" IS NULL) OR ("installment_number" BETWEEN 1 AND "installment_count" AND "installment_count" <= 120));
ALTER TABLE "inbox_items" ADD CONSTRAINT "inbox_items_resolved_valid" CHECK (("status" = 'PENDING') = ("resolved_at" IS NULL));
ALTER TABLE "inbox_cards" ADD CONSTRAINT "inbox_cards_closing_day_valid" CHECK ("closing_day" IS NULL OR "closing_day" BETWEEN 1 AND 31);
ALTER TABLE "inbox_cards" ADD CONSTRAINT "inbox_cards_limit_valid" CHECK ("limit" >= 0);

COMMIT;
