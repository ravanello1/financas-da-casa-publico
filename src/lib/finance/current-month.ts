import type { MonthOption } from "@/components/finance/types";

/** The mobile calendar opens the budget containing today's date in Brazil. */
export function currentFinancialMonth(months: MonthOption[], now = new Date()): MonthOption | undefined {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const part = (type: string) => parts.find((item) => item.type === type)?.value;
  const today = `${part("year")}-${part("month")}-${part("day")}`;
  const latest = [...months].sort((a, b) => b.year - a.year || b.month - a.month);
  return latest.find((month) => month.periodStart <= today && month.periodEnd >= today)
    ?? latest.find((month) => month.status === "OPEN") ?? latest[0];
}
