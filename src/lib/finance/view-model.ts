import "server-only";

import type {
  CategoryView,
  EntryView,
  ImportPreviewView,
  MonthOption,
  PaymentMethodView,
  SummaryView,
  CreditCardSummaryView,
  CreditStatementView,
} from "@/components/finance/types";
import type {
  CsvPreview,
  EntryDto,
  MonthDto,
  MonthSummaryDto,
  PaymentMethodDto,
  CreditCardSummaryDto,
  CreditStatementDto,
} from "@/server/finance/types";

import { cents, formatBrl } from "./money-format";
export { cents, formatBrl } from "./money-format";

export function toCreditStatementViews(statements: CreditStatementDto[]): CreditStatementView[] {
  return statements.map((statement) => ({
    ...statement,
    label: monthLabel(Number(statement.dueOn.slice(0, 4)), Number(statement.dueOn.slice(5, 7))),
    total: formatBrl(statement.total), closingLabel: statement.closingOn.split("-").reverse().join("/"), dueLabel: statement.dueOn.split("-").reverse().join("/"),
    paymentMonth: statement.paymentMonth ? { id: statement.paymentMonth.id, label: monthLabel(statement.paymentMonth.year, statement.paymentMonth.month), status: statement.paymentMonth.status } : null,
    items: statement.items.map((item) => ({ ...item, amount: formatBrl(item.amount) })),
  }));
}

export function toCreditCardSummaryView(summary: CreditCardSummaryDto): CreditCardSummaryView {
  return {
    limit: formatBrl(summary.limit), used: formatBrl(summary.used), available: formatBrl(summary.available),
    cards: summary.cards.map((card) => ({
      ...card, label: [card.bankName, card.name].filter(Boolean).join(" · "),
      limit: formatBrl(card.limit), used: formatBrl(card.used), available: formatBrl(card.available), monthlyExpense: formatBrl(card.monthlyExpense),
      limitInput: card.limit.replace(".", ","), usagePercent: percent(card.used, card.limit) ?? 0,
      overLimit: cents(card.available) < 0n,
      categories: card.categories.map((category) => ({ ...category, amount: formatBrl(category.amount) })),
    })),
  };
}

function percent(part: string, whole: string): number | null {
  const denominator = cents(whole);
  if (denominator <= 0n) return null;
  const numerator = cents(part);
  const roundedHundredths = (numerator * 10_000n + denominator / 2n) / denominator;
  return Number(roundedHundredths) / 100;
}

export function monthLabel(year: number, month: number): string {
  const label = new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1)));
  return label.charAt(0).toLocaleUpperCase("pt-BR") + label.slice(1);
}

export function toMonthOptions(
  months: MonthDto[],
  householdId: string,
): MonthOption[] {
  return months.map((month) => ({
    id: month.id,
    label: monthLabel(month.year, month.month),
    year: month.year,
    month: month.month,
    periodStart: month.periodStart,
    periodEnd: month.periodEnd,
    status: month.status,
    href: `/familias/${householdId}/meses/${month.id}`,
  }));
}

export function toSummaryView(summary: MonthSummaryDto): SummaryView {
  const expenseRatioPercent = summary.usagePercent === null
    ? null : Number(summary.usagePercent);
  return {
    income: formatBrl(summary.income),
    expenses: formatBrl(summary.expense),
    balance: formatBrl(summary.balance),
    expenseRatio: summary.usagePercent === null
      ? "Sem base" : `${summary.usagePercent.replace(".", ",")}%`,
    expenseRatioPercent,
    isNegative: cents(summary.cashBalance) < 0n,
    investment: formatBrl(summary.investment),
    cashIncome: formatBrl(summary.cashIncome),
    benefitsIncome: formatBrl(summary.benefitsIncome),
    cashBalance: formatBrl(summary.cashBalance),
    benefitsBalance: formatBrl(summary.benefitsBalance),
    benefitsIsNegative: cents(summary.benefitsBalance) < 0n,
  };
}

export function toCategoryViews(
  summary: MonthSummaryDto,
  householdId: string,
): CategoryView[] {
  return summary.categories.map((category) => ({
    id: category.id,
    name: category.name,
    scope: category.globalCategoryId ? "GLOBAL" : "MONTH",
    active: category.active,
    expected: formatBrl(category.expectedAmount),
    actual: formatBrl(category.spent),
    utilizationPercent: percent(category.spent, category.expectedAmount),
    editHref: `/familias/${householdId}/meses/${summary.month.id}/categorias/${category.id}/editar`,
  }));
}

export function toMethodViews(
  methods: PaymentMethodDto[],
  summary: MonthSummaryDto,
  householdId: string,
): PaymentMethodView[] {
  const spentById = new Map(summary.paymentMethods.map((method) => [method.id, method.spent]));
  return methods.map((method) => {
    const spent = spentById.get(method.id) ?? "0.00";
    return {
      id: method.id,
      name: method.name,
      amount: formatBrl(spent),
      sharePercent: percent(spent, summary.expense) ?? 0,
      active: method.active,
      editHref: `/familias/${householdId}/metodos/${method.id}/editar?mes=${summary.month.id}`,
    };
  });
}

export function toEntryViews(
  entries: EntryDto[],
  summary: MonthSummaryDto,
  methods: PaymentMethodDto[],
  householdId: string,
): EntryView[] {
  const categoriesById = new Map(summary.categories.map((category) => [category.id, category.name]));
  const methodsById = new Map(methods.map((method) => [method.id, method.name]));
  return entries.map((entry) => ({
    id: entry.id,
    kind: entry.kind,
    moneySource: entry.moneySource,
    description: entry.description,
    amount: formatBrl(entry.amount),
    occurredOn: entry.occurredOn?.split("-").reverse().join("/") ?? null,
    category: entry.monthCategoryId ? categoriesById.get(entry.monthCategoryId) ?? null : null,
    paymentMethod: entry.paymentMethodId ? methodsById.get(entry.paymentMethodId) ?? null : null,
    editHref: entry.creditStatementId ? undefined : `/familias/${householdId}/meses/${summary.month.id}/lancamentos/${entry.id}/editar`,
    creditStatementId: entry.creditStatementId,
    installment: entry.installment ? {
      ...entry.installment, total: formatBrl(entry.installment.total), paidAmount: formatBrl(entry.installment.paidAmount),
      remainingAmount: formatBrl(entry.installment.remainingAmount), progress: percent(entry.installment.paidAmount, entry.installment.total) ?? 0,
    } : undefined,
  }));
}

export function toImportPreviewView(
  preview: CsvPreview,
  filename: string,
  formatter: (value: string) => string = formatBrl,
): ImportPreviewView {
  const rows: ImportPreviewView["rows"] = [
    ...preview.categories.map((category) => ({
      row: category.sourceRow,
      type: "Categoria",
      description: category.name,
      amount: formatter(category.expectedAmount),
      status: "READY" as const,
      note: "Valor previsto",
    })),
    ...preview.entries.map((entry) => ({
      row: entry.sourceRow,
      type: entry.kind === "INCOME" ? "Entrada" : "Saída",
      description: entry.description,
      amount: formatter(entry.amount),
      status: "READY" as const,
      note: entry.categoryName ?? undefined,
    })),
    ...preview.issues.map((issue) => ({
      row: issue.sourceRow ?? 0,
      type: "Verificação",
      description: issue.message,
      amount: "—",
      status: "ERROR" as const,
    })),
  ].sort((a, b) => a.row - b.row);

  return {
    filename,
    income: formatter(preview.totals.income),
    expenses: formatter(preview.totals.expense),
    balance: formatter(preview.totals.balance),
    canConfirm: preview.valid,
    rows,
  };
}
