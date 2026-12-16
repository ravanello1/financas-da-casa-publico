export type EntryKind = "INCOME" | "EXPENSE" | "INVESTMENT";
export type MoneySource = "CASH" | "VA" | "VR";
export type DashboardView = "monthly" | "summary" | "activity" | "cards" | "settings";

export interface HistoryPointView {
  id: string;
  label: string;
  shortLabel: string;
  income: number;
  expense: number;
  investment: number;
  accumulatedInvestment: number;
  incomeLabel: string;
  expenseLabel: string;
  investmentLabel: string;
  accumulatedInvestmentLabel: string;
}

export interface ComparisonView {
  direction: "down" | "up" | "equal" | "unavailable";
  percent: string | null;
  difference: string;
  previousLabel?: string;
}

export interface CategoryShareView {
  id: string;
  name: string;
  value: number;
  amount: string;
  percent: number;
}

export interface AnalyticsView {
  history: HistoryPointView[];
  expenseChange: ComparisonView;
  investmentChange: ComparisonView;
  categories: CategoryShareView[];
  totalInvestment: string;
  averageInvestment: string;
  monthCount: number;
  usagePercent: number | null;
  expensePercent: number | null;
  investmentPercent: number | null;
  remainingPercent: number | null;
}

export interface MonthOption {
  id: string;
  label: string;
  year: number;
  month: number;
  periodStart: string;
  periodEnd: string;
  status: "OPEN" | "CLOSED";
  href: string;
}

export interface SummaryView {
  income: string;
  expenses: string;
  balance: string;
  expenseRatio: string;
  expenseRatioPercent: number | null;
  isNegative: boolean;
  investment: string;
  cashBalance: string;
  benefitsBalance: string;
  benefitsIsNegative: boolean;
  cashIncome: string;
  benefitsIncome: string;
}

export interface EntryView {
  id: string;
  kind: EntryKind;
  moneySource: MoneySource;
  description: string;
  amount: string;
  occurredOn: string | null;
  category: string | null;
  paymentMethod: string | null;
  editHref?: string;
  creditStatementId?: string;
  installment?: { purchaseId: string; number: number; count: number; total: string; paidAmount: string; remainingAmount: string; paid: boolean; progress: number; creditCardId: string; cardLabel: string; statementId?: string; closingOn?: string; dueOn?: string };
}

export interface CreditCardView {
  id: string; bankName: string; name: string | null; label: string; color: string;
  closingDay: number | null;
  limit: string; limitInput: string; used: string; available: string; monthlyExpense: string;
  usagePercent: number; overLimit: boolean;
  categories: Array<{ name: string; amount: string; percent: number }>;
}
export interface CreditCardSummaryView { cards: CreditCardView[]; limit: string; used: string; available: string }
export type CreditCardFormState = { error?: string; success?: string };
export type CreditCardFormAction = (state: CreditCardFormState, data: FormData) => Promise<CreditCardFormState>;
export type StatementPaymentAction = (statementId: string, paid: boolean, paymentOn?: string) => Promise<{ error?: string }>;
export interface CreditStatementView {
  id: string; cardId: string; cardLabel: string; color: string;
  label: string; closingOn: string; dueOn: string; closingLabel: string; dueLabel: string;
  total: string; paid: boolean; paymentOn: string | null;
  paymentMonth: { id: string; label: string; status: "OPEN" | "CLOSED" } | null;
  items: Array<{ id: string; description: string; category: string; amount: string; number: number; count: number }>;
}

export interface CategoryView {
  id: string;
  name: string;
  scope: "GLOBAL" | "MONTH";
  expected: string;
  actual: string;
  utilizationPercent: number | null;
  editHref?: string;
  active: boolean;
}

export interface GlobalCategoryView {
  id: string;
  name: string;
  defaultExpected: string;
  active: boolean;
  applicableMonths?: number;
  conflictingMonths?: number;
  editHref?: string;
}

export interface PaymentMethodView {
  id: string;
  name: string;
  amount: string;
  sharePercent: number;
  active?: boolean;
  editHref?: string;
}

export interface SelectOption {
  id: string;
  label: string;
}

export type FinanceFormAction = (formData: FormData) => void | Promise<void>;

export interface FinanceActions {
  updateMonthPeriod?: FinanceFormAction;
  createCategory?: FinanceFormAction;
  createPaymentMethod?: FinanceFormAction;
  closeMonth?: FinanceFormAction;
  reopenMonth?: FinanceFormAction;
  deleteEntry?: FinanceFormAction;
  setCreditStatementPaid?: StatementPaymentAction;
  createCreditCard?: CreditCardFormAction;
  updateCreditCards?: Record<string, CreditCardFormAction>;
}

export interface ImportPreviewRow {
  row: number;
  type: string;
  description: string;
  amount: string;
  status: "READY" | "SKIPPED" | "WARNING" | "ERROR";
  note?: string;
}

export interface ImportPreviewView {
  filename: string;
  income: string;
  expenses: string;
  balance: string;
  canConfirm: boolean;
  rows: ImportPreviewRow[];
}
