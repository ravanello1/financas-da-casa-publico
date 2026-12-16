import "server-only";
import { centsToMoney } from "@/server/finance/money";
import type { FinanceHistoryDto, MonthSummaryDto } from "@/server/finance/types";
import type { AnalyticsView, ComparisonView } from "@/components/finance/types";
import { cents, formatBrl, monthLabel } from "./view-model";

function ratio(part: bigint, total: bigint): number | null {
  if (total <= 0n) return null;
  const absolute = part < 0n ? -part : part;
  return Number((absolute * 10_000n + total / 2n) / total) / 100 * (part < 0n ? -1 : 1);
}

function comparison(value: bigint, previous: bigint | undefined, previousLabel?: string): ComparisonView {
  if (previous === undefined) return { direction: "unavailable", percent: null, difference: "R$ 0,00" };
  const delta = value - previous;
  const absolute = delta < 0n ? -delta : delta;
  const percent = ratio(absolute, previous);
  return {
    direction: delta < 0n ? "down" : delta > 0n ? "up" : "equal",
    percent: percent === null ? null : new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(percent) + "%",
    difference: formatBrl(centsToMoney(absolute)),
    previousLabel,
  };
}

export function toAnalyticsView(summary: MonthSummaryDto, history: FinanceHistoryDto[]): AnalyticsView {
  const currentKey = summary.month.year * 12 + summary.month.month;
  const ordered = history.filter((point) => point.year * 12 + point.month <= currentKey)
    .sort((a, b) => a.year - b.year || a.month - b.month);
  const previous = ordered.find((point) => point.year * 12 + point.month === currentKey - 1);
  const previousLabel = previous ? monthLabel(previous.year, previous.month) : undefined;
  const income = cents(summary.income);
  const expense = cents(summary.expense);
  const investment = cents(summary.investment);
  let totalInvestment = 0n;
  const points = ordered.map((point) => {
    totalInvestment += cents(point.investment);
    return {
      id: point.id,
      label: monthLabel(point.year, point.month),
      shortLabel: new Intl.DateTimeFormat("pt-BR", { month: "short", year: "2-digit", timeZone: "UTC" })
        .format(new Date(Date.UTC(point.year, point.month - 1, 1))).replace(" de ", "/").replaceAll(".", ""),
      income: Number(cents(point.income)) / 100,
      expense: Number(cents(point.expense)) / 100,
      investment: Number(cents(point.investment)) / 100,
      accumulatedInvestment: Number(totalInvestment) / 100,
      incomeLabel: formatBrl(point.income),
      expenseLabel: formatBrl(point.expense),
      investmentLabel: formatBrl(point.investment),
      accumulatedInvestmentLabel: formatBrl(centsToMoney(totalInvestment)),
    };
  });
  const categories = summary.categories.filter((category) => cents(category.spent) > 0n).map((category) => ({
    id: category.id, name: category.name, value: Number(cents(category.spent)) / 100,
    amount: formatBrl(category.spent), percent: ratio(cents(category.spent), expense) ?? 0,
  })).sort((a, b) => b.value - a.value);
  const categorized = summary.categories.reduce((total, category) => total + cents(category.spent), 0n);
  if (expense > categorized) categories.push({
    id: "uncategorized", name: "Sem categoria", value: Number(expense - categorized) / 100,
    amount: formatBrl(centsToMoney(expense - categorized)), percent: ratio(expense - categorized, expense) ?? 0,
  });
  categories.sort((a, b) => b.value - a.value);
  return {
    history: points.slice(-6),
    expenseChange: comparison(expense, previous ? cents(previous.expense) : undefined, previousLabel),
    investmentChange: comparison(investment, previous ? cents(previous.investment) : undefined, previousLabel),
    categories,
    totalInvestment: formatBrl(centsToMoney(totalInvestment)),
    averageInvestment: formatBrl(centsToMoney(ordered.length ? (totalInvestment + BigInt(Math.floor(ordered.length / 2))) / BigInt(ordered.length) : 0n)),
    monthCount: ordered.length,
    usagePercent: ratio(expense + investment, income),
    expensePercent: ratio(expense, income),
    investmentPercent: ratio(investment, income),
    remainingPercent: ratio(income - expense - investment, income),
  };
}
