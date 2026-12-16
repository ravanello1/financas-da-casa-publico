import type { Month, Prisma } from "@prisma/client";
import { calendarPeriod, type FinancialPeriod, suggestedPeriodEnd } from "@/lib/finance/financial-period";
import { audit } from "./common";
import { FinanceError, parseDate } from "./money";
import type { AuthorizedHouseholdContext } from "./types";

export function resolveMonthPeriod(month: Pick<Month, "year" | "month" | "periodStart" | "periodEnd">): FinancialPeriod {
  const calendar = calendarPeriod(month.year, month.month);
  return {
    periodStart: month.periodStart?.toISOString().slice(0, 10) ?? calendar.periodStart,
    periodEnd: month.periodEnd?.toISOString().slice(0, 10) ?? calendar.periodEnd,
  };
}

export function validatePeriod(period: FinancialPeriod): { periodStart: Date; periodEnd: Date } {
  const periodStart = parseDate(period.periodStart);
  const periodEnd = parseDate(period.periodEnd);
  if (periodEnd < periodStart) {
    throw new FinanceError("INVALID_PERIOD", "O término do mês financeiro deve ser igual ou posterior ao início.");
  }
  return { periodStart, periodEnd };
}

export async function saveMonthPeriod(
  db: Prisma.TransactionClient,
  context: AuthorizedHouseholdContext,
  month: Month,
  period: FinancialPeriod,
): Promise<Month> {
  const data = validatePeriod(period);
  const updated = await db.month.update({ where: { id: month.id, householdId: context.householdId }, data });
  await audit(db, context, "MONTH_PERIOD_UPDATED", "month", month.id, {
    before: { ...resolveMonthPeriod(month) }, after: { ...period },
  });
  return updated;
}

export async function startMonthOnIncome(
  db: Prisma.TransactionClient,
  context: AuthorizedHouseholdContext,
  month: Month,
  occurredOn: string,
): Promise<void> {
  // Preserve a manually configured end while it remains valid for this start.
  const calendar = calendarPeriod(month.year, month.month);
  const current = resolveMonthPeriod(month);
  const usesCalendar = current.periodStart === calendar.periodStart && current.periodEnd === calendar.periodEnd;
  const periodEnd = !usesCalendar && month.periodEnd && month.periodEnd.toISOString().slice(0, 10) >= occurredOn
    ? month.periodEnd.toISOString().slice(0, 10) : suggestedPeriodEnd(occurredOn);
  await saveMonthPeriod(db, context, month, { periodStart: occurredOn, periodEnd });
}
