CREATE TYPE "MoneySource" AS ENUM ('CASH', 'VA', 'VR');
ALTER TABLE "entries" ADD COLUMN "money_source" "MoneySource" NOT NULL DEFAULT 'CASH';
ALTER TABLE "entries" DROP CONSTRAINT "entries_amount_and_shape_check";
ALTER TABLE "entries" ADD CONSTRAINT "entries_amount_and_shape_check" CHECK (
  "amount" > 0 AND length(trim("description")) > 0 AND (
    ("kind" = 'INCOME' AND "month_category_id" IS NULL AND "payment_method_id" IS NULL) OR
    ("kind" = 'INVESTMENT' AND "money_source" = 'CASH' AND "month_category_id" IS NULL AND "payment_method_id" IS NULL) OR
    ("kind" = 'EXPENSE' AND "month_category_id" IS NOT NULL AND "payment_method_id" IS NOT NULL)
  )
);

-- Archive old choices without deleting transactions or modifying closed snapshots.
UPDATE "global_categories" SET "active" = false WHERE "normalized_name" NOT IN ('débito', 'crédito', 'va', 'vr');
UPDATE "payment_methods" SET "active" = false WHERE "normalized_name" NOT IN ('débito', 'crédito', 'va', 'vr');
UPDATE "month_categories" AS c SET "active" = false
FROM "months" AS m WHERE c."month_id" = m."id" AND m."status" = 'OPEN'
  AND c."normalized_name" NOT IN ('débito', 'crédito', 'va', 'vr');

INSERT INTO "global_categories" ("id", "household_id", "name", "normalized_name", "default_expected_amount", "active", "updated_at")
SELECT gen_random_uuid(), h."id", v.name, v.normalized, 0, true, now()
FROM "households" h CROSS JOIN (VALUES ('Débito', 'débito'), ('Crédito', 'crédito'), ('VA', 'va'), ('VR', 'vr')) v(name, normalized)
ON CONFLICT ("household_id", "normalized_name") DO UPDATE SET "active" = true;

INSERT INTO "payment_methods" ("id", "household_id", "name", "normalized_name", "active", "updated_at")
SELECT gen_random_uuid(), h."id", v.name, v.normalized, true, now()
FROM "households" h CROSS JOIN (VALUES ('Débito', 'débito'), ('Crédito', 'crédito'), ('VA', 'va'), ('VR', 'vr')) v(name, normalized)
ON CONFLICT ("household_id", "normalized_name") DO UPDATE SET "active" = true;

INSERT INTO "month_categories" ("id", "household_id", "month_id", "name", "normalized_name", "expected_amount", "position", "active", "updated_at")
SELECT gen_random_uuid(), m."household_id", m."id", v.name, v.normalized, 0, v.position, true, now()
FROM "months" m CROSS JOIN (VALUES ('Débito', 'débito', 0), ('Crédito', 'crédito', 1), ('VA', 'va', 2), ('VR', 'vr', 3)) v(name, normalized, position)
WHERE m."status" = 'OPEN'
ON CONFLICT ("month_id", "normalized_name") DO UPDATE SET "active" = true;
