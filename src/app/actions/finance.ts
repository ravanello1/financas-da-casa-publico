"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requireHouseholdAccess } from "@/lib/auth/authorization";
import { parseBrlInput } from "@/lib/finance/form-input";
import { MAX_INSTALLMENTS } from "@/lib/finance/installments";
import {
  applyGlobalCategory,
  createEntry,
  createGlobalCategory,
  createMonth,
  createMonthCategory,
  createPaymentMethod,
  deleteEntry,
  listEntries,
  listMonthCategories,
  setMonthStatus,
  setCreditStatementPaid,
  saveCreditCard,
  updateEntry,
  updateGlobalCategory,
  updateMonthCategory,
  updateMonthPeriod,
  updatePaymentMethod,
} from "@/server/finance";
import { FinanceError } from "@/server/finance/money";

const newMonthSchema = z.object({
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2000).max(2100),
  periodStart: z.iso.date().optional(),
  periodEnd: z.iso.date().optional(),
});

const idSchema = z.string().uuid();

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

function monthPath(householdId: string, monthId: string): string {
  if (!idSchema.safeParse(householdId).success || !idSchema.safeParse(monthId).success) redirect("/");
  return `/familias/${householdId}/meses/${monthId}`;
}

function operationError(error: unknown, path: string): never {
  if (error instanceof FinanceError) redirect(`${path}?erro=${encodeURIComponent(error.code)}`);
  throw error;
}

export async function createMonthAction(
  householdId: string,
  formData: FormData,
): Promise<void> {
  const context = await requireHouseholdAccess(householdId);
  const result = newMonthSchema.safeParse({
    month: formData.get("month"),
    year: formData.get("year"),
    periodStart: field(formData, "periodStart") || undefined,
    periodEnd: field(formData, "periodEnd") || undefined,
  });
  const basePath = `/familias/${householdId}/meses`;
  if (!result.success) redirect(`${basePath}/novo?erro=campos`);

  let created;
  try {
    created = await createMonth(context, result.data);
  } catch (error) {
    operationError(error, `${basePath}/novo`);
  }
  revalidatePath(basePath);
  redirect(`${basePath}/${created.id}`);
}

export async function updateMonthPeriodAction(
  householdId: string,
  formData: FormData,
): Promise<void> {
  const context = await requireHouseholdAccess(householdId);
  const monthId = field(formData, "monthId");
  const path = monthPath(householdId, monthId);
  const input = z.object({
    monthId: idSchema,
    periodStart: z.iso.date(),
    periodEnd: z.iso.date(),
  }).safeParse({
    monthId,
    periodStart: field(formData, "periodStart"),
    periodEnd: field(formData, "periodEnd"),
  });
  if (!input.success) redirect(`${path}?erro=INVALID_PERIOD`);
  try {
    await updateMonthPeriod(context, input.data);
  } catch (error) {
    operationError(error, path);
  }
  revalidatePath(path);
  redirect(`${path}?visao=ajustes&sucesso=periodo`);
}

export async function createEntryAction(
  householdId: string,
  formData: FormData,
): Promise<void> {
  const context = await requireHouseholdAccess(householdId);
  const monthId = field(formData, "monthId");
  const path = monthPath(householdId, monthId);
  const amount = parseBrlInput(field(formData, "amount"));
  const input = z.object({
    monthId: idSchema,
    kind: z.enum(["INCOME", "EXPENSE", "INVESTMENT"]),
    moneySource: z.enum(["CASH", "VA", "VR"]),
    description: z.string().trim().min(1).max(300),
    occurredOn: z.iso.date(),
    startsFinancialMonth: z.boolean(),
    amount: z.string().regex(/^\d{1,12}\.\d{2}$/),
    monthCategoryId: idSchema.optional(),
    paymentMethodId: idSchema.optional(),
    installmentCount: z.coerce.number().int().min(1).max(MAX_INSTALLMENTS).optional(),
    creditCardId: idSchema.optional(),
  }).safeParse({
    monthId,
    kind: field(formData, "kind"),
    moneySource: field(formData, "moneySource") || "CASH",
    description: field(formData, "description"),
    occurredOn: field(formData, "occurredOn"),
    startsFinancialMonth: field(formData, "startsFinancialMonth") === "true",
    amount,
    monthCategoryId: field(formData, "monthCategoryId") || undefined,
    paymentMethodId: field(formData, "paymentMethodId") || undefined,
    installmentCount: field(formData, "installmentCount") || undefined,
    creditCardId: field(formData, "creditCardId") || undefined,
  });
  if (!input.success) redirect(`${path}?erro=campos`);

  try {
    await createEntry(context, input.data);
  } catch (error) {
    operationError(error, path);
  }
  revalidatePath("/familias/[householdId]/meses/[monthId]", "page");
  redirect(`${path}?visao=atividade&sucesso=lancamento`);
}

export async function createEntryCategoryAction(householdId: string, monthId: string, name: string) {
  const context = await requireHouseholdAccess(householdId);
  const input = z.object({ monthId: idSchema, name: z.string().trim().min(1).max(100) }).safeParse({ monthId, name });
  if (!input.success) return { error: "Informe um nome de categoria com até 100 caracteres." };
  try {
    const category = await createMonthCategory(context, { monthId, name: input.data.name, expectedAmount: "0.00" });
    revalidatePath(monthPath(householdId, monthId));
    return { category: { id: category.id, label: category.name } };
  } catch (error) {
    if (error instanceof FinanceError) return { error: error.code === "CONFLICT" ? "Já existe uma categoria com esse nome neste mês." : error.message };
    throw error;
  }
}

export async function setCreditStatementPaidAction(householdId: string, monthId: string, statementId: string, paid: boolean, paymentOn?: string): Promise<{ error?: string }> {
  const context = await requireHouseholdAccess(householdId);
  monthPath(householdId, monthId);
  if (!idSchema.safeParse(statementId).success || typeof paid !== "boolean" || (paid && paymentOn !== undefined && !z.iso.date().safeParse(paymentOn).success)) return { error: "Confira os dados do pagamento." };
  try {
    await setCreditStatementPaid(context, { statementId, monthId, paid, paymentOn });
  } catch (error) {
    if (error instanceof FinanceError) return { error: error.message };
    throw error;
  }
  revalidatePath("/familias/[householdId]/meses/[monthId]", "page");
  return {};
}

export async function saveCreditCardAction(householdId: string, monthId: string, cardId: string | null, _previous: { error?: string; success?: string }, formData: FormData): Promise<{ error?: string; success?: string }> {
  const context = await requireHouseholdAccess(householdId);
  monthPath(householdId, monthId);
  const result = z.object({ bankName: z.string().trim().min(1).max(100), name: z.string().trim().max(100), limit: z.string().regex(/^\d{1,12}\.\d{2}$/), color: z.string().regex(/^#[0-9a-f]{6}$/i), closingDay: z.coerce.number().int().min(1).max(31) }).safeParse({
    bankName: field(formData, "bankName"), name: field(formData, "name"), limit: parseBrlInput(field(formData, "limit")), color: field(formData, "color"), closingDay: field(formData, "closingDay"),
  });
  if (!result.success) return { error: "Confira o banco, o limite, o fechamento e a cor do cartão." };
  try {
    await saveCreditCard(context, { ...result.data, ...(cardId ? { id: cardId } : {}) });
  } catch (error) {
    if (error instanceof FinanceError) return { error: error.message };
    throw error;
  }
  revalidatePath("/familias/[householdId]/meses/[monthId]", "page");
  revalidatePath("/familias/[householdId]/meses/[monthId]/lancamentos/novo", "page");
  return { success: "Cartão salvo." };
}

export async function createCategoryAction(
  householdId: string,
  formData: FormData,
): Promise<void> {
  const context = await requireHouseholdAccess(householdId);
  const monthId = field(formData, "monthId");
  const path = monthPath(householdId, monthId);
  const expectedAmount = parseBrlInput(field(formData, "expectedAmount"));
  const input = z.object({
    monthId: idSchema,
    scope: z.enum(["GLOBAL", "MONTH"]),
    name: z.string().trim().min(1).max(100),
    expectedAmount: z.string().regex(/^\d{1,12}\.\d{2}$/),
  }).safeParse({
    monthId,
    scope: field(formData, "scope"),
    name: field(formData, "name"),
    expectedAmount,
  });
  if (!input.success) redirect(`${path}?erro=campos`);

  try {
    if (input.data.scope === "GLOBAL") {
      await createGlobalCategory(context, {
        name: input.data.name,
        defaultExpectedAmount: input.data.expectedAmount,
        applyToOpenMonths: field(formData, "applyToOpenMonths") === "true",
      });
    } else {
      await createMonthCategory(context, {
        monthId: input.data.monthId,
        name: input.data.name,
        expectedAmount: input.data.expectedAmount,
      });
    }
  } catch (error) {
    operationError(error, path);
  }
  revalidatePath(path);
  redirect(`${path}?visao=ajustes&sucesso=categoria`);
}

export async function createPaymentMethodAction(
  householdId: string,
  monthId: string,
  formData: FormData,
): Promise<void> {
  const context = await requireHouseholdAccess(householdId);
  const path = monthPath(householdId, monthId);
  const name = field(formData, "name").trim();
  if (!name || name.length > 100) redirect(`${path}?erro=campos`);
  try {
    await createPaymentMethod(context, { name });
  } catch (error) {
    operationError(error, path);
  }
  revalidatePath(path);
  redirect(`${path}?visao=ajustes&sucesso=metodo`);
}

export async function setMonthStatusAction(
  householdId: string,
  status: "OPEN" | "CLOSED",
  formData: FormData,
): Promise<void> {
  const context = await requireHouseholdAccess(householdId, ["OWNER"]);
  const monthId = field(formData, "monthId");
  const path = monthPath(householdId, monthId);
  if (!idSchema.safeParse(monthId).success) redirect("/");
  try {
    await setMonthStatus(context, { monthId, status });
  } catch (error) {
    operationError(error, path);
  }
  revalidatePath(path);
  redirect(`${path}?visao=ajustes&sucesso=mes`);
}

export async function deleteEntryAction(
  householdId: string,
  monthId: string,
  formData: FormData,
): Promise<void> {
  const context = await requireHouseholdAccess(householdId);
  const entryId = field(formData, "entryId");
  const path = monthPath(householdId, monthId);
  if (!idSchema.safeParse(monthId).success || !idSchema.safeParse(entryId).success) redirect("/");
  const entries = await listEntries(context, monthId);
  if (!entries.some((entry) => entry.id === entryId)) redirect(`${path}?erro=nao-encontrado`);
  try {
    await deleteEntry(context, entryId);
  } catch (error) {
    operationError(error, path);
  }
  revalidatePath("/familias/[householdId]/meses/[monthId]", "page");
  redirect(`${path}?visao=atividade&sucesso=excluido`);
}

export async function updateEntryAction(
  householdId: string,
  monthId: string,
  entryId: string,
  formData: FormData,
): Promise<void> {
  const context = await requireHouseholdAccess(householdId);
  const path = monthPath(householdId, monthId);
  if (!idSchema.safeParse(monthId).success || !idSchema.safeParse(entryId).success) redirect("/");
  const amount = parseBrlInput(field(formData, "amount"));
  const input = z.object({
    kind: z.enum(["INCOME", "EXPENSE", "INVESTMENT"]),
    moneySource: z.enum(["CASH", "VA", "VR"]),
    description: z.string().trim().min(1).max(300),
    occurredOn: z.iso.date().optional(),
    startsFinancialMonth: z.boolean(),
    amount: z.string().regex(/^\d{1,12}\.\d{2}$/),
    monthCategoryId: idSchema.optional(),
    paymentMethodId: idSchema.optional(),
    creditCardId: idSchema.optional(),
  }).safeParse({
    kind: field(formData, "kind"),
    moneySource: field(formData, "moneySource") || "CASH",
    description: field(formData, "description"),
    occurredOn: field(formData, "occurredOn") || undefined,
    startsFinancialMonth: field(formData, "startsFinancialMonth") === "true",
    amount,
    monthCategoryId: field(formData, "monthCategoryId") || undefined,
    paymentMethodId: field(formData, "paymentMethodId") || undefined,
    creditCardId: field(formData, "creditCardId") || undefined,
  });
  if (!input.success) redirect(`${path}?erro=campos`);
  const entries = await listEntries(context, monthId);
  if (!entries.some((entry) => entry.id === entryId)) redirect(`${path}?erro=nao-encontrado`);
  try {
    await updateEntry(context, entryId, input.data);
  } catch (error) {
    operationError(error, path);
  }
  revalidatePath("/familias/[householdId]/meses/[monthId]", "page");
  redirect(`${path}?visao=atividade&sucesso=lancamento`);
}

export async function updateMonthCategoryAction(
  householdId: string,
  monthId: string,
  categoryId: string,
  formData: FormData,
): Promise<void> {
  const context = await requireHouseholdAccess(householdId);
  const path = monthPath(householdId, monthId);
  const expectedAmount = parseBrlInput(field(formData, "expectedAmount"));
  const input = z.object({
    name: z.string().trim().min(1).max(100),
    expectedAmount: z.string().regex(/^\d{1,12}\.\d{2}$/),
  }).safeParse({ name: field(formData, "name"), expectedAmount });
  if (!input.success || !idSchema.safeParse(categoryId).success) redirect(`${path}?erro=campos`);
  try {
    const categories = await listMonthCategories(context, monthId);
    if (!categories.some((category) => category.id === categoryId)) {
      throw new FinanceError("NOT_FOUND", "Categoria não encontrada.", 404);
    }
    await updateMonthCategory(context, categoryId, input.data);
  } catch (error) {
    operationError(error, path);
  }
  revalidatePath(path);
  redirect(`${path}?visao=ajustes&sucesso=categoria`);
}

export async function updatePaymentMethodAction(
  householdId: string,
  monthId: string,
  methodId: string,
  formData: FormData,
): Promise<void> {
  const context = await requireHouseholdAccess(householdId);
  const path = monthPath(householdId, monthId);
  const name = field(formData, "name").trim();
  if (!name || name.length > 100 || !idSchema.safeParse(methodId).success) {
    redirect(`${path}?erro=campos`);
  }
  try {
    await updatePaymentMethod(context, methodId, { name });
  } catch (error) {
    operationError(error, path);
  }
  revalidatePath(path);
  redirect(`${path}?visao=ajustes&sucesso=metodo`);
}

export async function createGlobalCategoryAction(
  householdId: string,
  formData: FormData,
): Promise<void> {
  const context = await requireHouseholdAccess(householdId);
  const path = `/familias/${householdId}/categorias`;
  const amount = parseBrlInput(field(formData, "expectedAmount"));
  const input = z.object({
    name: z.string().trim().min(1).max(100),
    amount: z.string().regex(/^\d{1,12}\.\d{2}$/),
  }).safeParse({ name: field(formData, "name"), amount });
  if (!input.success) redirect(`${path}?erro=campos`);
  try {
    await createGlobalCategory(context, {
      name: input.data.name,
      defaultExpectedAmount: input.data.amount,
      applyToOpenMonths: field(formData, "applyToOpenMonths") === "true",
    });
  } catch (error) {
    operationError(error, path);
  }
  revalidatePath(path);
  redirect(`${path}?sucesso=criada`);
}

export async function updateGlobalCategoryAction(
  householdId: string,
  categoryId: string,
  formData: FormData,
): Promise<void> {
  const context = await requireHouseholdAccess(householdId);
  const path = `/familias/${householdId}/categorias`;
  const amount = parseBrlInput(field(formData, "expectedAmount"));
  const input = z.object({
    name: z.string().trim().min(1).max(100),
    amount: z.string().regex(/^\d{1,12}\.\d{2}$/),
  }).safeParse({ name: field(formData, "name"), amount });
  if (!input.success || !idSchema.safeParse(categoryId).success) {
    redirect(`${path}?erro=campos`);
  }
  try {
    await updateGlobalCategory(context, categoryId, {
      name: input.data.name,
      defaultExpectedAmount: input.data.amount,
      active: field(formData, "active") === "true",
    });
  } catch (error) {
    operationError(error, path);
  }
  revalidatePath(path);
  redirect(`${path}?sucesso=atualizada`);
}

export async function applyGlobalCategoryAction(
  householdId: string,
  formData: FormData,
): Promise<void> {
  const context = await requireHouseholdAccess(householdId, ["OWNER"]);
  const path = `/familias/${householdId}/categorias`;
  const categoryId = field(formData, "categoryId");
  if (!idSchema.safeParse(categoryId).success) redirect(`${path}?erro=campos`);
  try {
    await applyGlobalCategory(context, categoryId);
  } catch (error) {
    operationError(error, path);
  }
  revalidatePath(path);
  redirect(`${path}?sucesso=aplicada`);
}
