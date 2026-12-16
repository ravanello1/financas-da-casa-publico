-- Partial indexes and NULLS LAST are maintained in SQL because Prisma 6 cannot
-- express this index in schema.prisma. Keep it when generating future migrations.
-- The index matches the activity filter and its full, deterministic ordering.
-- CONCURRENTLY lets writes continue while PostgreSQL builds the index.
CREATE INDEX CONCURRENTLY "entries_active_timeline_idx"
ON "entries" (
  "household_id",
  "month_id",
  "occurred_on" DESC NULLS LAST,
  "created_at" DESC,
  "id" DESC
)
WHERE "deleted_at" IS NULL;
