-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "HouseholdRole" AS ENUM ('OWNER', 'EDITOR');

-- CreateEnum
CREATE TYPE "MonthStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "EntryKind" AS ENUM ('INCOME', 'EXPENSE');

-- CreateEnum
CREATE TYPE "ImportStatus" AS ENUM ('COMMITTED');

-- CreateEnum
CREATE TYPE "ImportRowStatus" AS ENUM ('CREATED', 'CATEGORY_ONLY', 'SKIPPED');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "google_subject" VARCHAR(255) NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "email_normalized" VARCHAR(320) NOT NULL,
    "name" VARCHAR(200),
    "image" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "households" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'BRL',
    "timezone" VARCHAR(100) NOT NULL DEFAULT 'America/Sao_Paulo',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "households_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "household_members" (
    "household_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "HouseholdRole" NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "household_members_pkey" PRIMARY KEY ("household_id","user_id")
);

-- CreateTable
CREATE TABLE "household_invites" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "email_normalized" VARCHAR(320) NOT NULL,
    "role" "HouseholdRole" NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "accepted_at" TIMESTAMPTZ(6),
    "accepted_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "household_invites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "months" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "year" SMALLINT NOT NULL,
    "month" SMALLINT NOT NULL,
    "status" "MonthStatus" NOT NULL DEFAULT 'OPEN',
    "closed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "months_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "global_categories" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "normalized_name" VARCHAR(100) NOT NULL,
    "default_expected_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "global_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "month_categories" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "month_id" UUID NOT NULL,
    "global_category_id" UUID,
    "name" VARCHAR(100) NOT NULL,
    "normalized_name" VARCHAR(100) NOT NULL,
    "expected_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "position" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "month_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_methods" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "normalized_name" VARCHAR(100) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "payment_methods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "entries" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "month_id" UUID NOT NULL,
    "month_category_id" UUID,
    "payment_method_id" UUID,
    "kind" "EntryKind" NOT NULL,
    "description" VARCHAR(300) NOT NULL,
    "occurred_on" DATE,
    "amount" DECIMAL(14,2) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_batches" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "month_id" UUID NOT NULL,
    "file_hash" CHAR(64) NOT NULL,
    "filename" VARCHAR(255) NOT NULL,
    "adapter_version" INTEGER NOT NULL,
    "status" "ImportStatus" NOT NULL DEFAULT 'COMMITTED',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "import_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_rows" (
    "id" UUID NOT NULL,
    "import_batch_id" UUID NOT NULL,
    "source_row" INTEGER NOT NULL,
    "source_column" INTEGER NOT NULL,
    "status" "ImportRowStatus" NOT NULL,
    "entry_id" UUID,
    "month_category_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "import_rows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_events" (
    "id" UUID NOT NULL,
    "household_id" UUID NOT NULL,
    "actor_user_id" UUID NOT NULL,
    "action" VARCHAR(80) NOT NULL,
    "entity_type" VARCHAR(80) NOT NULL,
    "entity_id" UUID NOT NULL,
    "details" JSONB,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_google_subject_key" ON "users"("google_subject");

-- CreateIndex
CREATE INDEX "users_email_normalized_idx" ON "users"("email_normalized");

-- CreateIndex
CREATE INDEX "household_members_user_id_idx" ON "household_members"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "household_invites_token_hash_key" ON "household_invites"("token_hash");

-- CreateIndex
CREATE INDEX "household_invites_household_id_email_normalized_expires_at_idx" ON "household_invites"("household_id", "email_normalized", "expires_at");

-- CreateIndex
CREATE INDEX "months_household_id_status_year_month_idx" ON "months"("household_id", "status", "year", "month");

-- CreateIndex
CREATE UNIQUE INDEX "months_household_id_year_month_key" ON "months"("household_id", "year", "month");

-- CreateIndex
CREATE UNIQUE INDEX "months_id_household_id_key" ON "months"("id", "household_id");

-- CreateIndex
CREATE UNIQUE INDEX "global_categories_household_id_normalized_name_key" ON "global_categories"("household_id", "normalized_name");

-- CreateIndex
CREATE UNIQUE INDEX "global_categories_id_household_id_key" ON "global_categories"("id", "household_id");

-- CreateIndex
CREATE INDEX "month_categories_household_id_month_id_position_idx" ON "month_categories"("household_id", "month_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "month_categories_id_month_id_key" ON "month_categories"("id", "month_id");

-- CreateIndex
CREATE UNIQUE INDEX "month_categories_month_id_normalized_name_key" ON "month_categories"("month_id", "normalized_name");

-- CreateIndex
CREATE UNIQUE INDEX "month_categories_month_id_global_category_id_key" ON "month_categories"("month_id", "global_category_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_methods_household_id_normalized_name_key" ON "payment_methods"("household_id", "normalized_name");

-- CreateIndex
CREATE UNIQUE INDEX "payment_methods_id_household_id_key" ON "payment_methods"("id", "household_id");

-- CreateIndex
CREATE INDEX "entries_household_id_month_id_kind_deleted_at_idx" ON "entries"("household_id", "month_id", "kind", "deleted_at");

-- CreateIndex
CREATE INDEX "entries_month_id_month_category_id_deleted_at_idx" ON "entries"("month_id", "month_category_id", "deleted_at");

-- CreateIndex
CREATE INDEX "entries_month_id_payment_method_id_deleted_at_idx" ON "entries"("month_id", "payment_method_id", "deleted_at");

-- CreateIndex
CREATE INDEX "entries_month_id_occurred_on_idx" ON "entries"("month_id", "occurred_on");

-- CreateIndex
CREATE INDEX "import_batches_household_id_created_at_idx" ON "import_batches"("household_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "import_batches_household_id_month_id_file_hash_key" ON "import_batches"("household_id", "month_id", "file_hash");

-- CreateIndex
CREATE UNIQUE INDEX "import_rows_entry_id_key" ON "import_rows"("entry_id");

-- CreateIndex
CREATE UNIQUE INDEX "import_rows_import_batch_id_source_row_source_column_key" ON "import_rows"("import_batch_id", "source_row", "source_column");

-- CreateIndex
CREATE INDEX "audit_events_household_id_occurred_at_idx" ON "audit_events"("household_id", "occurred_at");

-- CreateIndex
CREATE INDEX "audit_events_household_id_entity_type_entity_id_idx" ON "audit_events"("household_id", "entity_type", "entity_id");

-- AddForeignKey
ALTER TABLE "household_members" ADD CONSTRAINT "household_members_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "household_members" ADD CONSTRAINT "household_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "household_invites" ADD CONSTRAINT "household_invites_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "household_invites" ADD CONSTRAINT "household_invites_accepted_by_user_id_fkey" FOREIGN KEY ("accepted_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "months" ADD CONSTRAINT "months_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "global_categories" ADD CONSTRAINT "global_categories_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "month_categories" ADD CONSTRAINT "month_categories_month_id_household_id_fkey" FOREIGN KEY ("month_id", "household_id") REFERENCES "months"("id", "household_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "month_categories" ADD CONSTRAINT "month_categories_global_category_id_household_id_fkey" FOREIGN KEY ("global_category_id", "household_id") REFERENCES "global_categories"("id", "household_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_methods" ADD CONSTRAINT "payment_methods_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entries" ADD CONSTRAINT "entries_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entries" ADD CONSTRAINT "entries_month_id_household_id_fkey" FOREIGN KEY ("month_id", "household_id") REFERENCES "months"("id", "household_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entries" ADD CONSTRAINT "entries_month_category_id_month_id_fkey" FOREIGN KEY ("month_category_id", "month_id") REFERENCES "month_categories"("id", "month_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entries" ADD CONSTRAINT "entries_payment_method_id_household_id_fkey" FOREIGN KEY ("payment_method_id", "household_id") REFERENCES "payment_methods"("id", "household_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_month_id_household_id_fkey" FOREIGN KEY ("month_id", "household_id") REFERENCES "months"("id", "household_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_rows" ADD CONSTRAINT "import_rows_import_batch_id_fkey" FOREIGN KEY ("import_batch_id") REFERENCES "import_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_rows" ADD CONSTRAINT "import_rows_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_rows" ADD CONSTRAINT "import_rows_month_category_id_fkey" FOREIGN KEY ("month_category_id") REFERENCES "month_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Prisma does not model CHECK constraints. Keep money and row shape valid even if
-- an application code path accidentally skips a domain validator.
ALTER TABLE "months" ADD CONSTRAINT "months_period_check"
  CHECK ("year" BETWEEN 1900 AND 2100 AND "month" BETWEEN 1 AND 12);
ALTER TABLE "months" ADD CONSTRAINT "months_closed_at_check"
  CHECK (("status" = 'OPEN' AND "closed_at" IS NULL) OR ("status" = 'CLOSED' AND "closed_at" IS NOT NULL));
ALTER TABLE "global_categories" ADD CONSTRAINT "global_categories_expected_check"
  CHECK ("default_expected_amount" >= 0 AND length(trim("normalized_name")) > 0);
ALTER TABLE "month_categories" ADD CONSTRAINT "month_categories_expected_check"
  CHECK ("expected_amount" >= 0 AND length(trim("normalized_name")) > 0 AND "position" >= 0);
ALTER TABLE "payment_methods" ADD CONSTRAINT "payment_methods_name_check"
  CHECK (length(trim("normalized_name")) > 0);
ALTER TABLE "entries" ADD CONSTRAINT "entries_amount_and_shape_check"
  CHECK (
    "amount" > 0 AND length(trim("description")) > 0 AND
    (("kind" = 'INCOME' AND "month_category_id" IS NULL AND "payment_method_id" IS NULL) OR
     ("kind" = 'EXPENSE' AND "month_category_id" IS NOT NULL AND "payment_method_id" IS NOT NULL))
  );
ALTER TABLE "import_rows" ADD CONSTRAINT "import_rows_shape_check"
  CHECK (
    "source_row" > 0 AND "source_column" > 0 AND
    (("status" = 'CREATED' AND "entry_id" IS NOT NULL) OR
     ("status" = 'CATEGORY_ONLY' AND "entry_id" IS NULL AND "month_category_id" IS NOT NULL) OR
     ("status" = 'SKIPPED' AND "entry_id" IS NULL))
  );
ALTER TABLE "household_invites" ADD CONSTRAINT "household_invites_acceptance_check"
  CHECK (("accepted_at" IS NULL) = ("accepted_by_user_id" IS NULL));

-- An import row may refer only to records in its batch's month and household.
CREATE FUNCTION "check_import_row_scope"() RETURNS trigger AS $$
DECLARE
  target_month UUID;
  target_household UUID;
BEGIN
  SELECT "month_id", "household_id" INTO target_month, target_household
    FROM "import_batches" WHERE "id" = NEW."import_batch_id";
  IF target_month IS NULL THEN
    RAISE EXCEPTION 'invalid import batch' USING ERRCODE = '23503';
  END IF;
  IF NEW."entry_id" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "entries" WHERE "id" = NEW."entry_id"
      AND "month_id" = target_month AND "household_id" = target_household
  ) THEN
    RAISE EXCEPTION 'entry outside import scope' USING ERRCODE = '23503';
  END IF;
  IF NEW."month_category_id" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "month_categories" WHERE "id" = NEW."month_category_id"
      AND "month_id" = target_month AND "household_id" = target_household
  ) THEN
    RAISE EXCEPTION 'category outside import scope' USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "import_rows_scope_trigger"
  BEFORE INSERT OR UPDATE OF "import_batch_id", "entry_id", "month_category_id"
  ON "import_rows" FOR EACH ROW EXECUTE FUNCTION "check_import_row_scope"();
