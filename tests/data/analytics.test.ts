import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { toAnalyticsView } from "../../src/lib/finance/analytics";
import { currentFinancialMonth } from "../../src/lib/finance/current-month";
import type { FinanceHistoryDto, MonthSummaryDto } from "../../src/server/finance/types";
import type { MonthOption } from "../../src/components/finance/types";

function summary(overrides: Partial<MonthSummaryDto> = {}): MonthSummaryDto {
  return {
    month: { id: "oct", year: 2026, month: 10, status: "OPEN", closedAt: null, periodStart: "2026-09-25", periodEnd: "2026-10-24" },
    income: "4000.00", expense: "1000.00", investment: "500.00", balance: "2500.00", usagePercent: "25.00",
    cashIncome: "3000.00", benefitsIncome: "1000.00", cashBalance: "2000.00", benefitsBalance: "500.00", categories: [], paymentMethods: [], ...overrides,
  };
}
function point(month: number, expense = "1000.00", investment = "100.00", year = 2026): FinanceHistoryDto {
  return { id: `${year}-${month}`, year, month, income: "4000.00", expense, investment };
}

describe("financial analytics", () => {
  it("compares only the preceding reference month and includes investments in usage", () => {
    const result = toAnalyticsView(summary(), [point(10, "1000.00", "500.00"), point(9, "1250.00", "250.00")]);
    expect(result.expenseChange).toMatchObject({ direction: "down", percent: "20%", difference: "R$ 250,00", previousLabel: "Setembro de 2026" });
    expect(result.investmentChange).toMatchObject({ direction: "up", percent: "100%" });
    expect(result.usagePercent).toBe(37.5);
    expect(result.remainingPercent).toBe(62.5);
    expect(result.history.map((item) => item.id)).toEqual(["2026-9", "2026-10"]);
  });

  it("does not compare nonconsecutive months or divide by zero", () => {
    expect(toAnalyticsView(summary(), [point(8), point(10)]).expenseChange.direction).toBe("unavailable");
    const result = toAnalyticsView(summary(), [point(9, "0.00", "0.00"), point(10)]);
    expect(result.expenseChange).toMatchObject({ direction: "up", percent: null, difference: "R$ 1.000,00" });
    expect(toAnalyticsView(summary({ income: "0.00" }), [point(10)]).usagePercent).toBeNull();
    expect(toAnalyticsView(summary({ expense: "1000.00" }), [point(9)]).expenseChange.direction).toBe("equal");
  });

  it("shows spending increases, January comparisons and deficits without clamping financial percentages", () => {
    const result = toAnalyticsView(summary({ month: { ...summary().month, year: 2027, month: 1 }, income: "3.00", expense: "4.00", investment: "0.00" }), [point(12, "2.00"), point(1, "4.00", "0.00", 2027)]);
    expect(result.expenseChange).toMatchObject({ direction: "up", percent: "100%", previousLabel: "Dezembro de 2026" });
    expect(result.usagePercent).toBe(133.33);
    expect(result.remainingPercent).toBe(-33.33);
  });

  it("includes archived categories and uncategorized spending in a complete distribution", () => {
    const categories = [
      { id: "a", monthId: "oct", globalCategoryId: null, name: "Débito", expectedAmount: "0.00", active: true, position: 0, spent: "300.00" },
      { id: "b", monthId: "oct", globalCategoryId: null, name: "Categoria arquivada", expectedAmount: "0.00", active: false, position: 1, spent: "200.00" },
    ];
    const result = toAnalyticsView(summary({ categories }), [point(10)]);
    expect(result.categories.map((item) => [item.name, item.percent])).toEqual([["Sem categoria", 50], ["Débito", 30], ["Categoria arquivada", 20]]);
    expect(result.categories.reduce((sum, item) => sum + item.value, 0)).toBe(1000);
  });

  it("accumulates all registered months before showing six points, excludes future data and rounds cents", () => {
    const result = toAnalyticsView(summary(), Array.from({ length: 11 }, (_, i) => point(i + 1, "0.00", "0.01")));
    expect(result.monthCount).toBe(10);
    expect(result.history).toHaveLength(6);
    expect(result.history[0].accumulatedInvestmentLabel).toBe("R$ 0,05");
    expect(result.totalInvestment).toBe("R$ 0,10");
    expect(result.averageInvestment).toBe("R$ 0,01");
    expect(toAnalyticsView(summary(), [point(9, "0.00", "0.01"), point(10, "0.00", "0.00")]).averageInvestment).toBe("R$ 0,01");
  });

  it("handles the first empty month and retains exact large monetary totals", () => {
    const result = toAnalyticsView(summary({ income: "0.00", expense: "0.00", investment: "0.00" }), [point(10, "0.00", "0.00")]);
    expect(result.categories).toEqual([]);
    expect(result.totalInvestment).toBe("R$ 0,00");
    expect(result.expenseChange.direction).toBe("unavailable");
    expect(result.usagePercent).toBeNull();
    expect(toAnalyticsView(summary(), [point(9, "0.00", "999999999999.99"), point(10, "0.00", "0.01")]).totalInvestment).toBe("R$ 1.000.000.000.000,00");
  });
});

describe("mobile current financial month", () => {
  const months: MonthOption[] = [
    { id: "oct", year: 2026, month: 10, label: "Outubro", periodStart: "2026-09-25", periodEnd: "2026-10-24", status: "OPEN", href: "/oct" },
    { id: "nov", year: 2026, month: 11, label: "Novembro", periodStart: "2026-10-25", periodEnd: "2026-11-24", status: "OPEN", href: "/nov" },
  ];
  it("uses the moving salary window and Brazil's timezone rather than the calendar label", () => {
    expect(currentFinancialMonth(months, new Date("2026-10-25T02:00:00Z"))?.id).toBe("oct");
    expect(currentFinancialMonth(months, new Date("2026-10-25T03:00:00Z"))?.id).toBe("nov");
    expect(currentFinancialMonth(months, new Date("2026-09-28T12:00:00Z"))?.id).toBe("oct");
  });
  it("keeps the current closed month accessible and falls back when no period matches", () => {
    expect(currentFinancialMonth(months.map((item) => ({ ...item, status: "CLOSED" })), new Date("2026-09-28T12:00:00Z"))?.id).toBe("oct");
    expect(currentFinancialMonth(months, new Date("2027-01-01"))?.id).toBe("nov");
    expect(currentFinancialMonth([], new Date())).toBeUndefined();
  });
});
