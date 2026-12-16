import { EntryKind, ImportRowStatus } from "@prisma/client";
import { audit, monthForHousehold, requireMember, writeTransaction } from "./common";
import { previewLegacyCsv } from "./legacy-csv";
import { FinanceError, normalizeName } from "./money";
import type { AuthorizedHouseholdContext, CsvPreview } from "./types";

export type CsvCommitResult = {
  batchId: string;
  alreadyImported: boolean;
  createdEntries: number;
  createdCategories: number;
  totals: CsvPreview["totals"];
};

function safeFilename(value: string): string {
  if (typeof value !== "string") throw new FinanceError("INVALID_FILENAME", "Nome do arquivo inválido.");
  const name = value.replaceAll("\\", "/").split("/").at(-1)?.replace(/[\u0000-\u001f\u007f]/gu, "").trim() ?? "";
  if (!name || name.length > 255) throw new FinanceError("INVALID_FILENAME", "Nome do arquivo inválido.");
  return name;
}

export async function commitLegacyCsv(
  context: AuthorizedHouseholdContext,
  input: { monthId: string; csvText: string; filename: string },
): Promise<CsvCommitResult> {
  const preview = previewLegacyCsv(input.csvText);
  if (!preview.valid) {
    throw new FinanceError("CSV_RECONCILIATION_FAILED", "Corrija os problemas encontrados na prévia antes de importar.", 422);
  }
  const filename = safeFilename(input.filename);
  return writeTransaction(async (db) => {
    await requireMember(db, context);
    await monthForHousehold(db, context, input.monthId, true);
    const alreadyImported = await db.importBatch.findFirst({
      where: { householdId: context.householdId, monthId: input.monthId, fileHash: preview.fileHash },
      select: { id: true },
    });
    if (alreadyImported) {
      return { batchId: alreadyImported.id, alreadyImported: true, createdEntries: 0, createdCategories: 0, totals: preview.totals };
    }
    const existingEntryCount = await db.entry.count({ where: { householdId: context.householdId, monthId: input.monthId } });
    const existingBatchCount = await db.importBatch.count({ where: { householdId: context.householdId, monthId: input.monthId } });
    if (existingEntryCount > 0 || existingBatchCount > 0) {
      throw new FinanceError("MONTH_NOT_EMPTY", "Importe o CSV em um mês sem lançamentos anteriores.", 409);
    }
    const batch = await db.importBatch.create({
      data: { householdId: context.householdId, monthId: input.monthId, fileHash: preview.fileHash, filename, adapterVersion: preview.adapterVersion },
    });
    const categoryIds = new Map<string, string>();
    let createdCategories = 0;
    for (const [position, category] of preview.categories.entries()) {
      const { normalizedName } = normalizeName(category.name);
      const existing = await db.monthCategory.findFirst({ where: { householdId: context.householdId, monthId: input.monthId, normalizedName } });
      if (existing) {
        if (!existing.active) throw new FinanceError("ARCHIVED_CATEGORY", `A categoria ${category.name} está arquivada.`, 409);
        const updated = await db.monthCategory.update({ where: { id: existing.id }, data: { expectedAmount: category.expectedAmount } });
        categoryIds.set(normalizedName, updated.id);
      } else {
        const created = await db.monthCategory.create({
          data: { householdId: context.householdId, monthId: input.monthId, name: category.name, normalizedName, expectedAmount: category.expectedAmount, position },
        });
        categoryIds.set(normalizedName, created.id);
        createdCategories += 1;
      }
    }
    const methodIds = new Map<string, string>();
    for (const methodName of preview.paymentMethods) {
      const { name, normalizedName } = normalizeName(methodName);
      const existing = await db.paymentMethod.findFirst({ where: { householdId: context.householdId, normalizedName } });
      if (existing && !existing.active) throw new FinanceError("ARCHIVED_METHOD", `O método ${name} está arquivado.`, 409);
      if (existing) {
        methodIds.set(normalizedName, existing.id);
      } else {
        const created = await db.paymentMethod.create({ data: { householdId: context.householdId, name, normalizedName } });
        methodIds.set(normalizedName, created.id);
      }
    }
    for (const entry of preview.entries) {
      const categoryId = entry.categoryName ? categoryIds.get(normalizeName(entry.categoryName).normalizedName) : null;
      const paymentMethodId = entry.paymentMethodName ? methodIds.get(normalizeName(entry.paymentMethodName).normalizedName) : null;
      if (entry.kind === EntryKind.EXPENSE && (!categoryId || !paymentMethodId)) {
        throw new FinanceError("INVALID_REFERENCE", "Categoria ou método ausente na importação.");
      }
      const created = await db.entry.create({
        data: {
          householdId: context.householdId,
          monthId: input.monthId,
          kind: entry.kind,
          description: normalizeName(entry.description, 300).name,
          amount: entry.amount,
          occurredOn: null,
          monthCategoryId: categoryId ?? null,
          paymentMethodId: paymentMethodId ?? null,
        },
      });
      await db.importRow.create({
        data: { importBatchId: batch.id, sourceRow: entry.sourceRow, sourceColumn: entry.sourceColumn, status: ImportRowStatus.CREATED, entryId: created.id, monthCategoryId: categoryId ?? null },
      });
    }
    const expenseRows = new Set(preview.entries.filter((entry) => entry.kind === EntryKind.EXPENSE).map((entry) => entry.sourceRow));
    for (const category of preview.categories) {
      if (expenseRows.has(category.sourceRow)) continue;
      await db.importRow.create({
        data: { importBatchId: batch.id, sourceRow: category.sourceRow, sourceColumn: 8, status: ImportRowStatus.CATEGORY_ONLY, monthCategoryId: categoryIds.get(normalizeName(category.name).normalizedName) ?? null },
      });
    }
    await audit(db, context, "CSV_IMPORTED", "import_batch", batch.id, { monthId: input.monthId, entries: preview.entries.length, categories: preview.categories.length, totals: preview.totals });
    return { batchId: batch.id, alreadyImported: false, createdEntries: preview.entries.length, createdCategories, totals: preview.totals };
  });
}
