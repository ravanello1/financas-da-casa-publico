export interface FinancialPeriod {
  periodStart: string;
  periodEnd: string;
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function calendarPeriod(year: number, month: number): FinancialPeriod {
  return {
    periodStart: isoDate(new Date(Date.UTC(year, month - 1, 1))),
    periodEnd: isoDate(new Date(Date.UTC(year, month, 0))),
  };
}

/** Inclusive end: the day before the next payment, clamped for shorter months. */
export function suggestedPeriodEnd(periodStart: string): string {
  const start = new Date(`${periodStart}T00:00:00.000Z`);
  const lastDay = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 2, 0)).getUTCDate();
  const nextPayment = new Date(Date.UTC(
    start.getUTCFullYear(), start.getUTCMonth() + 1, Math.min(start.getUTCDate(), lastDay),
  ));
  nextPayment.setUTCDate(nextPayment.getUTCDate() - 1);
  return isoDate(nextPayment);
}

export function formatPeriodDate(date: string): string {
  return date.split("-").reverse().join("/");
}

export function isOutsidePeriod(date: string, period: FinancialPeriod): boolean {
  return date.length === 10 && (date < period.periodStart || date > period.periodEnd);
}
