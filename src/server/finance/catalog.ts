import { MonthStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { audit, globalCategoryDto, monthCategoryDto, monthForHousehold, paymentMethodDto, requireMember, writeTransaction } from "./common";
import { canonicalMoney, FinanceError, normalizeName, validateId } from "./money";
import type { AuthorizedHouseholdContext, GlobalCategoryDto, MonthCategoryDto, MonthDto, PaymentMethodDto } from "./types";
import { monthDto } from "./common";
import { DEFAULT_CATEGORIES } from "./default-catalog";

function protectDefaultName(existing: string, replacement?: { normalizedName: string }): void {
  if (replacement && replacement.normalizedName !== existing && DEFAULT_CATEGORIES.some((name) => name.toLocaleLowerCase("pt-BR") === existing)) {
    throw new FinanceError("FIXED_CATEGORY", "Débito, Crédito, VA e VR mantêm seus nomes. Você pode ajustar as previsões.");
  }
}

export async function listGlobalCategories(context: AuthorizedHouseholdContext): Promise<GlobalCategoryDto[]> {
  await requireMember(prisma, context);
  const categories = await prisma.globalCategory.findMany({ where: { householdId: context.householdId }, orderBy: { name: "asc" } });
  return categories.map(globalCategoryDto);
}

export async function previewGlobalCategoryApplication(context: AuthorizedHouseholdContext, name: string, globalCategoryId?: string): Promise<{ applicable: MonthDto[]; alreadyApplied: MonthDto[]; conflicts: MonthDto[] }> {
  await requireMember(prisma, context);
  if (globalCategoryId) validateId(globalCategoryId);
  const { normalizedName } = normalizeName(name);
  const months = await prisma.month.findMany({
    where: { householdId: context.householdId, status: MonthStatus.OPEN },
    include: { categories: { where: { OR: [{ normalizedName }, ...(globalCategoryId ? [{ globalCategoryId }] : [])] }, select: { id: true, globalCategoryId: true } } },
    orderBy: [{ year: "desc" }, { month: "desc" }],
  });
  return {
    applicable: months.filter((month) => month.categories.length === 0).map(monthDto),
    alreadyApplied: months.filter((month) => globalCategoryId && month.categories.some((category) => category.globalCategoryId === globalCategoryId)).map(monthDto),
    conflicts: months.filter((month) => month.categories.length > 0 && !month.categories.some((category) => category.globalCategoryId === globalCategoryId)).map(monthDto),
  };
}

export async function createGlobalCategory(
  context: AuthorizedHouseholdContext,
  input: { name: string; defaultExpectedAmount: string; applyToOpenMonths?: boolean },
): Promise<GlobalCategoryDto> {
  const { name, normalizedName } = normalizeName(input.name);
  const defaultExpectedAmount = canonicalMoney(input.defaultExpectedAmount);
  return writeTransaction(async (db) => {
    await requireMember(db, context, input.applyToOpenMonths === true);
    const openMonths = input.applyToOpenMonths
      ? await db.month.findMany({ where: { householdId: context.householdId, status: MonthStatus.OPEN }, include: { categories: { where: { normalizedName }, select: { id: true } } } })
      : [];
    if (openMonths.some((month) => month.categories.length > 0)) {
      throw new FinanceError("CATEGORY_CONFLICT", "Uma categoria com este nome já existe em um mês aberto.", 409);
    }
    const category = await db.globalCategory.create({ data: { householdId: context.householdId, name, normalizedName, defaultExpectedAmount } });
    if (openMonths.length > 0) {
      await db.monthCategory.createMany({
        data: openMonths.map((month) => ({ householdId: context.householdId, monthId: month.id, globalCategoryId: category.id, name, normalizedName, expectedAmount: defaultExpectedAmount })),
      });
    }
    await audit(db, context, "GLOBAL_CATEGORY_CREATED", "global_category", category.id, { appliedMonths: openMonths.length });
    return globalCategoryDto(category);
  });
}

export async function updateGlobalCategory(
  context: AuthorizedHouseholdContext,
  categoryId: string,
  patch: { name?: string; defaultExpectedAmount?: string; active?: boolean },
): Promise<GlobalCategoryDto> {
  validateId(categoryId);
  if (Object.keys(patch).length === 0) throw new FinanceError("EMPTY_UPDATE", "Nenhuma alteração informada.");
  const name = patch.name === undefined ? undefined : normalizeName(patch.name);
  const defaultExpectedAmount = patch.defaultExpectedAmount === undefined ? undefined : canonicalMoney(patch.defaultExpectedAmount);
  if (patch.active !== undefined && typeof patch.active !== "boolean") throw new FinanceError("INVALID_STATUS", "Status inválido.");
  return writeTransaction(async (db) => {
    await requireMember(db, context);
    const existing = await db.globalCategory.findFirst({ where: { id: categoryId, householdId: context.householdId } });
    if (!existing) throw new FinanceError("NOT_FOUND", "Categoria não encontrada.", 404);
    protectDefaultName(existing.normalizedName, name);
    const updated = await db.globalCategory.update({
      where: { id: categoryId, householdId: context.householdId },
      data: { ...(name ?? {}), ...(defaultExpectedAmount === undefined ? {} : { defaultExpectedAmount }), ...(patch.active === undefined ? {} : { active: patch.active }) },
    });
    await audit(db, context, "GLOBAL_CATEGORY_UPDATED", "global_category", categoryId, { before: globalCategoryDto(existing), after: globalCategoryDto(updated) });
    return globalCategoryDto(updated);
  });
}

export async function applyGlobalCategory(context: AuthorizedHouseholdContext, categoryId: string): Promise<{ appliedMonths: number }> {
  validateId(categoryId);
  return writeTransaction(async (db) => {
    await requireMember(db, context, true);
    const category = await db.globalCategory.findFirst({ where: { id: categoryId, householdId: context.householdId, active: true } });
    if (!category) throw new FinanceError("NOT_FOUND", "Categoria global ativa não encontrada.", 404);
    const months = await db.month.findMany({
      where: { householdId: context.householdId, status: MonthStatus.OPEN },
      include: { categories: { where: { OR: [{ normalizedName: category.normalizedName }, { globalCategoryId: categoryId }] }, select: { id: true, globalCategoryId: true } } },
    });
    if (months.some((month) => month.categories.length > 0 && !month.categories.some((category) => category.globalCategoryId === categoryId))) {
      throw new FinanceError("CATEGORY_CONFLICT", "Uma categoria com este nome já existe em um mês aberto.", 409);
    }
    const missingMonths = months.filter((month) => month.categories.length === 0);
    if (missingMonths.length > 0) {
      await db.monthCategory.createMany({
        data: missingMonths.map((month) => ({ householdId: context.householdId, monthId: month.id, globalCategoryId: category.id, name: category.name, normalizedName: category.normalizedName, expectedAmount: category.defaultExpectedAmount })),
      });
    }
    await audit(db, context, "GLOBAL_CATEGORY_APPLIED", "global_category", category.id, { appliedMonths: missingMonths.length });
    return { appliedMonths: missingMonths.length };
  });
}

export async function listMonthCategories(context: AuthorizedHouseholdContext, monthId: string): Promise<MonthCategoryDto[]> {
  await requireMember(prisma, context);
  await monthForHousehold(prisma, context, monthId);
  const categories = await prisma.monthCategory.findMany({ where: { householdId: context.householdId, monthId }, orderBy: [{ position: "asc" }, { name: "asc" }] });
  return categories.map(monthCategoryDto);
}

export async function createMonthCategory(
  context: AuthorizedHouseholdContext,
  input: { monthId: string; name: string; expectedAmount: string; globalCategoryId?: string | null },
): Promise<MonthCategoryDto> {
  const { name, normalizedName } = normalizeName(input.name);
  const expectedAmount = canonicalMoney(input.expectedAmount);
  return writeTransaction(async (db) => {
    await requireMember(db, context);
    await monthForHousehold(db, context, input.monthId, true);
    if (input.globalCategoryId) {
      validateId(input.globalCategoryId);
      const global = await db.globalCategory.findFirst({ where: { id: input.globalCategoryId, householdId: context.householdId, active: true } });
      if (!global) throw new FinanceError("INVALID_REFERENCE", "Categoria global inválida.");
    }
    const last = await db.monthCategory.aggregate({ where: { householdId: context.householdId, monthId: input.monthId }, _max: { position: true } });
    const category = await db.monthCategory.create({
      data: { householdId: context.householdId, monthId: input.monthId, globalCategoryId: input.globalCategoryId || null, name, normalizedName, expectedAmount, position: (last._max.position ?? -1) + 1 },
    });
    await audit(db, context, "MONTH_CATEGORY_CREATED", "month_category", category.id, { monthId: input.monthId });
    return monthCategoryDto(category);
  });
}

export async function updateMonthCategory(
  context: AuthorizedHouseholdContext,
  categoryId: string,
  patch: { name?: string; expectedAmount?: string; active?: boolean },
): Promise<MonthCategoryDto> {
  validateId(categoryId);
  if (Object.keys(patch).length === 0) throw new FinanceError("EMPTY_UPDATE", "Nenhuma alteração informada.");
  const name = patch.name === undefined ? undefined : normalizeName(patch.name);
  const expectedAmount = patch.expectedAmount === undefined ? undefined : canonicalMoney(patch.expectedAmount);
  if (patch.active !== undefined && typeof patch.active !== "boolean") throw new FinanceError("INVALID_STATUS", "Status inválido.");
  return writeTransaction(async (db) => {
    await requireMember(db, context);
    const existing = await db.monthCategory.findFirst({ where: { id: categoryId, householdId: context.householdId } });
    if (!existing) throw new FinanceError("NOT_FOUND", "Categoria do mês não encontrada.", 404);
    protectDefaultName(existing.normalizedName, name);
    await monthForHousehold(db, context, existing.monthId, true);
    const updated = await db.monthCategory.update({
      where: { id: categoryId },
      data: { ...(name ?? {}), ...(expectedAmount === undefined ? {} : { expectedAmount }), ...(patch.active === undefined ? {} : { active: patch.active }) },
    });
    await audit(db, context, "MONTH_CATEGORY_UPDATED", "month_category", categoryId, { before: monthCategoryDto(existing), after: monthCategoryDto(updated) });
    return monthCategoryDto(updated);
  });
}

export async function listPaymentMethods(context: AuthorizedHouseholdContext): Promise<PaymentMethodDto[]> {
  await requireMember(prisma, context);
  const methods = await prisma.paymentMethod.findMany({ where: { householdId: context.householdId }, orderBy: { name: "asc" } });
  return methods.map(paymentMethodDto);
}

export async function createPaymentMethod(context: AuthorizedHouseholdContext, input: { name: string }): Promise<PaymentMethodDto> {
  const { name, normalizedName } = normalizeName(input.name);
  return writeTransaction(async (db) => {
    await requireMember(db, context);
    const method = await db.paymentMethod.create({ data: { householdId: context.householdId, name, normalizedName } });
    await audit(db, context, "PAYMENT_METHOD_CREATED", "payment_method", method.id);
    return paymentMethodDto(method);
  });
}

export async function updatePaymentMethod(context: AuthorizedHouseholdContext, methodId: string, patch: { name?: string; active?: boolean }): Promise<PaymentMethodDto> {
  validateId(methodId);
  if (Object.keys(patch).length === 0) throw new FinanceError("EMPTY_UPDATE", "Nenhuma alteração informada.");
  const name = patch.name === undefined ? undefined : normalizeName(patch.name);
  if (patch.active !== undefined && typeof patch.active !== "boolean") throw new FinanceError("INVALID_STATUS", "Status inválido.");
  return writeTransaction(async (db) => {
    await requireMember(db, context);
    const existing = await db.paymentMethod.findFirst({ where: { id: methodId, householdId: context.householdId } });
    if (!existing) throw new FinanceError("NOT_FOUND", "Método não encontrado.", 404);
    protectDefaultName(existing.normalizedName, name);
    if (name && name.normalizedName !== existing.normalizedName) {
      const closedUse = await db.entry.findFirst({
        where: { householdId: context.householdId, paymentMethodId: methodId, month: { status: MonthStatus.CLOSED } },
        select: { id: true },
      });
      if (closedUse) throw new FinanceError("METHOD_IN_CLOSED_MONTH", "Este método está no histórico de um mês fechado. Crie outro método para preservar o nome anterior.", 409);
    }
    const updated = await db.paymentMethod.update({ where: { id: methodId, householdId: context.householdId }, data: { ...(name ?? {}), ...(patch.active === undefined ? {} : { active: patch.active }) } });
    await audit(db, context, "PAYMENT_METHOD_UPDATED", "payment_method", methodId, { before: paymentMethodDto(existing), after: paymentMethodDto(updated) });
    return paymentMethodDto(updated);
  });
}
