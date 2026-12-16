import type { EntryKind, HouseholdRole, MonthStatus, MoneySource } from "@prisma/client";

/** Construct this only from a verified server session, never from request JSON. */
export type AuthorizedHouseholdContext = {
  householdId: string;
  userId: string;
  role?: HouseholdRole;
};

export type MonthDto = {
  id: string;
  year: number;
  month: number;
  status: MonthStatus;
  closedAt: string | null;
  periodStart: string;
  periodEnd: string;
};

export type GlobalCategoryDto = {
  id: string;
  name: string;
  defaultExpectedAmount: string;
  active: boolean;
};

export type MonthCategoryDto = {
  id: string;
  monthId: string;
  globalCategoryId: string | null;
  name: string;
  expectedAmount: string;
  active: boolean;
  position: number;
};

export type PaymentMethodDto = {
  id: string;
  name: string;
  active: boolean;
};

export type EntryDto = {
  id: string;
  monthId: string;
  monthCategoryId: string | null;
  paymentMethodId: string | null;
  kind: EntryKind;
  moneySource: MoneySource;
  description: string;
  occurredOn: string | null;
  amount: string;
  createdAt: string;
  installment?: InstallmentDto;
  creditStatementId?: string;
};

export type InstallmentDto = {
  purchaseId: string;
  number: number;
  count: number;
  total: string;
  paidAmount: string;
  remainingAmount: string;
  paid: boolean;
  creditCardId: string;
  cardLabel: string;
  statementId?: string;
  closingOn?: string;
  dueOn?: string;
};

export type CreditCardDto = {
  id: string; bankName: string; name: string | null; limit: string; color: string;
  closingDay: number | null;
  used: string; available: string; monthlyExpense: string;
  categories: Array<{ name: string; amount: string; percent: number }>;
};

export type CreditCardSummaryDto = {
  cards: CreditCardDto[]; limit: string; used: string; available: string;
};

export type CreditStatementDto = {
  id: string; cardId: string; cardLabel: string; color: string;
  year: number; month: number; closingOn: string; dueOn: string;
  total: string; paid: boolean; paymentOn: string | null;
  paymentMonth: { id: string; year: number; month: number; status: MonthStatus } | null;
  items: Array<{ id: string; description: string; category: string; amount: string; number: number; count: number }>;
};

export type CreateEntryInput = {
  monthId: string;
  kind: EntryKind;
  moneySource?: MoneySource;
  description: string;
  occurredOn: string;
  startsFinancialMonth?: boolean;
  amount: string;
  monthCategoryId?: string | null;
  paymentMethodId?: string | null;
  installmentCount?: number;
  creditCardId?: string;
};

export type UpdateEntryInput = Partial<Omit<CreateEntryInput, "monthId">>;

export type MonthSummaryDto = {
  month: MonthDto;
  income: string;
  expense: string;
  balance: string;
  usagePercent: string | null;
  investment: string;
  cashIncome: string;
  benefitsIncome: string;
  cashBalance: string;
  benefitsBalance: string;
  categories: Array<MonthCategoryDto & { spent: string }>;
  paymentMethods: Array<PaymentMethodDto & { spent: string }>;
  creditEntries?: EntryDto[];
};

export type FinanceHistoryDto = {
  id: string;
  year: number;
  month: number;
  income: string;
  expense: string;
  investment: string;
};

export type CsvIssue = {
  sourceRow: number | null;
  code: string;
  message: string;
};

export type CsvCategory = {
  sourceRow: number;
  name: string;
  expectedAmount: string;
};

export type CsvEntry = {
  sourceRow: number;
  sourceColumn: number;
  kind: EntryKind;
  description: string;
  amount: string;
  categoryName: string | null;
  paymentMethodName: string | null;
};

export type CsvPreview = {
  adapterVersion: 1;
  fileHash: string;
  valid: boolean;
  issues: CsvIssue[];
  categories: CsvCategory[];
  entries: CsvEntry[];
  paymentMethods: string[];
  totals: {
    income: string;
    expense: string;
    balance: string;
    usagePercent: string | null;
  };
  controls: {
    income: string | null;
    expense: string | null;
    balance: string | null;
    usagePercent: string | null;
  };
};
