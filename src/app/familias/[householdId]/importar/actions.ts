"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireHouseholdAccess } from "@/lib/auth/authorization";
import { OPEN_FINANCE_MAX_BYTES } from "@/lib/finance/open-finance";
import { commitOpenFinanceImport, previewOpenFinanceImport, type OpenFinanceCommitResult, type OpenFinancePreview } from "@/server/finance";
import { FinanceError } from "@/server/finance/money";

export type OpenFinanceActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

const choicesSchema = z.record(
  z.string().max(160),
  z.object({ creditCardId: z.uuid().optional(), closingDay: z.number().int().min(1).max(31).optional() }).strict(),
).refine((value) => Object.keys(value).length <= 10);
const inputSchema = z.object({ text: z.string().min(1).max(OPEN_FINANCE_MAX_BYTES), cards: choicesSchema.default({}) });

async function run<T>(operation: () => Promise<T>): Promise<OpenFinanceActionResult<T>> {
  try {
    return { ok: true, data: await operation() };
  } catch (error) {
    if (error instanceof FinanceError) return { ok: false, error: error.message };
    throw error;
  }
}

export async function previewOpenFinanceAction(householdId: string, input: unknown): Promise<OpenFinanceActionResult<OpenFinancePreview>> {
  const context = await requireHouseholdAccess(householdId);
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Envie um arquivo JSON de até 100 KB." };
  return run(() => previewOpenFinanceImport(context, parsed.data));
}

export async function commitOpenFinanceAction(householdId: string, input: unknown): Promise<OpenFinanceActionResult<OpenFinanceCommitResult>> {
  const context = await requireHouseholdAccess(householdId);
  const parsed = inputSchema.extend({ fileHash: z.string().regex(/^[0-9a-f]{64}$/u) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Gere a prévia novamente antes de importar." };
  const result = await run(() => commitOpenFinanceImport(context, parsed.data));
  if (result.ok) revalidatePath("/familias/[householdId]/meses/[monthId]", "page");
  return result;
}
