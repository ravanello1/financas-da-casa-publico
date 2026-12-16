BEGIN;

-- CreateTable
CREATE TABLE "external_records" (
    "household_id" UUID NOT NULL,
    "source" VARCHAR(40) NOT NULL,
    "external_id" VARCHAR(200) NOT NULL,
    "entity_type" VARCHAR(40) NOT NULL,
    "entity_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "external_records_pkey" PRIMARY KEY ("household_id","source","external_id")
);

-- CreateIndex
CREATE INDEX "external_records_household_id_entity_type_entity_id_idx" ON "external_records"("household_id", "entity_type", "entity_id");

-- AddForeignKey
ALTER TABLE "external_records" ADD CONSTRAINT "external_records_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "external_records" ADD CONSTRAINT "external_records_entity_type_valid" CHECK ("entity_type" IN ('entry', 'credit_purchase', 'credit_card'));

COMMIT;
