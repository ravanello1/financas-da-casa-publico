import { MonthStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { calendarPeriod, type FinancialPeriod, suggestedPeriodEnd } from "@/lib/finance/financial-period";
import { audit, monthDto, monthForHousehold, requireMember, writeTransaction } from "./common";
import { FinanceError } from "./money";
import { saveMonthPeriod, validatePeriod } from "./period";
import { DEFAULT_CATEGORIES, ensureDefaultCatalog } from "./default-catalog";
import { materializeInstallments } from "./installments";
import type { AuthorizedHouseholdContext, MonthDto } from "./types";

export async function listMonths(context: AuthorizedHouseholdContext): Promise<MonthDto[]> {
  await requireMember(prisma, context);
  const months = await prisma.month.findMany({
    where: { householdId: context.householdId },
    orderBy: [{ year: "desc" }, { month: "desc" }],
  });
  return months.map(monthDto);
}

export async function getMonth(context: AuthorizedHouseholdContext, monthId: string): Promise<MonthDto> {
  await requireMember(prisma, context);
  return monthDto(await monthForHousehold(prisma, context, monthId));
}

export async function createMonth(context: AuthorizedHouseholdContext, input: { year: number; month: number; periodStart?: string; periodEnd?: string }): Promise<MonthDto> {
  if (!Number.isInteger(input.year) || input.year < 1900 || input.year > 2100 || !Number.isInteger(input.month) || input.month < 1 || input.month > 12) {
    throw new FinanceError("INVALID_MONTH", "Informe um ano e um mês válidos.");
  }
  const calendar = calendarPeriod(input.year, input.month);
  const period = input.periodStart || input.periodEnd ? validatePeriod({
    periodStart: input.periodStart ?? calendar.periodStart,
    periodEnd: input.periodEnd ?? suggestedPeriodEnd(input.periodStart ?? calendar.periodStart),
  }) : {};
  return writeTransaction(async (db) => {
    await requireMember(db, context);
    await ensureDefaultCatalog(db, context.householdId);
    const month = await db.month.create({ data: { householdId: context.householdId, year: input.year, month: input.month, ...period } });
    const categories = await db.globalCategory.findMany({
      where: { householdId: context.householdId, active: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    const defaultOrder = new Map<string, number>(DEFAULT_CATEGORIES.map((name, index) => [name.toLocaleLowerCase("pt-BR"), index]));
    categories.sort((a, b) => (defaultOrder.get(a.normalizedName) ?? 4) - (defaultOrder.get(b.normalizedName) ?? 4));
    if (categories.length > 0) {
      await db.monthCategory.createMany({
        data: categories.map((category, position) => ({
          householdId: context.householdId,
          monthId: month.id,
          globalCategoryId: category.id,
          name: category.name,
          normalizedName: category.normalizedName,
          expectedAmount: category.defaultExpectedAmount,
          position,
        })),
      });
    }
    await materializeInstallments(db, context, month);
    await audit(db, context, "MONTH_CREATED", "month", month.id, { year: input.year, month: input.month, periodStart: monthDto(month).periodStart, periodEnd: monthDto(month).periodEnd, copiedCategories: categories.length });
    return monthDto(month);
  });
}

export async function updateMonthPeriod(
  context: AuthorizedHouseholdContext,
  input: FinancialPeriod & { monthId: string },
): Promise<MonthDto> {
  return writeTransaction(async (db) => {
    await requireMember(db, context);
    const month = await monthForHousehold(db, context, input.monthId, true);
    return monthDto(await saveMonthPeriod(db, context, month, {
      periodStart: input.periodStart, periodEnd: input.periodEnd,
    }));
  });
}

export async function setMonthStatus(
  context: AuthorizedHouseholdContext,
  input: { monthId: string; status: MonthStatus },
): Promise<MonthDto> {
  if (input.status !== MonthStatus.OPEN && input.status !== MonthStatus.CLOSED) {
    throw new FinanceError("INVALID_STATUS", "Status inválido.");
  }
  return writeTransaction(async (db) => {
    await requireMember(db, context, true);
    const month = await monthForHousehold(db, context, input.monthId);
    if (month.status === input.status) {
      if (month.status === MonthStatus.OPEN) await materializeInstallments(db, context, month);
      return monthDto(month);
    }
    const updated = await db.month.update({
      where: { id: month.id, householdId: context.householdId },
      data: { status: input.status, closedAt: input.status === MonthStatus.CLOSED ? new Date() : null },
    });
    if (updated.status === MonthStatus.OPEN) await materializeInstallments(db, context, updated);
    await audit(db, context, input.status === MonthStatus.CLOSED ? "MONTH_CLOSED" : "MONTH_REOPENED", "month", month.id);
    return monthDto(updated);
  });
}
