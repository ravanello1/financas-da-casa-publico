import { z } from "zod";
import { calendarPeriod } from "./financial-period";

/**
 * Normalized bank export (Open Finance) accepted by the import screen.
 * The file never carries documents (CPF/CNPJ), account numbers or tokens.
 */
export const OPEN_FINANCE_FORMAT = "financas-da-casa/open-finance";
export const OPEN_FINANCE_VERSION = 1;
export const OPEN_FINANCE_MAX_BYTES = 100_000;
export const OPEN_FINANCE_MAX_TRANSACTIONS = 500;

const money = z.string().regex(/^(?:0|[1-9]\d{0,11})\.\d{2}$/u, "valor no formato 1234.56");
const isoDate = z.iso.date();
const externalId = z.string().trim().min(1).max(160).regex(/^[\w.:/-]+$/u, "identificador externo inválido");
const text = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\u0000-\u001f\u007f]+$/u, "texto inválido");

/** CASH moves the checking account; CARD_PURCHASE commits card limit; the rest are never imported as spending. */
export const OPEN_FINANCE_KINDS = ["CASH", "CARD_PURCHASE", "CARD_PAYMENT", "CARD_CREDIT", "INTERNAL"] as const;
export type OpenFinanceKind = (typeof OPEN_FINANCE_KINDS)[number];

const cardSchema = z.object({
  externalId,
  bankName: text(100),
  name: text(100).optional(),
  limit: money,
  closingDay: z.number().int().min(1).max(31).optional(),
}).strict();

const transactionSchema = z.object({
  externalId,
  kind: z.enum(OPEN_FINANCE_KINDS),
  date: isoDate,
  description: text(300),
  amount: money,
  direction: z.enum(["INFLOW", "OUTFLOW"]),
  category: text(100).optional(),
  cardExternalId: externalId.optional(),
  /** Groups the monthly rows of one installment purchase ("PARC 02/03" and "03/03"). */
  purchaseKey: externalId.optional(),
  installment: z.object({ number: z.number().int().min(1).max(120), count: z.number().int().min(1).max(120) }).strict()
    .refine((value) => value.number <= value.count, "parcela maior que o total").optional(),
}).strict().superRefine((row, ctx) => {
  if (row.kind === "CARD_PURCHASE" && !row.cardExternalId) ctx.addIssue({ code: "custom", message: "compra no cartão sem cartão", path: ["cardExternalId"] });
  if (row.kind === "CARD_PURCHASE" && row.direction !== "OUTFLOW") ctx.addIssue({ code: "custom", message: "compra no cartão precisa ser saída", path: ["direction"] });
  if (row.kind !== "CARD_PURCHASE" && (row.installment || row.purchaseKey)) ctx.addIssue({ code: "custom", message: "parcelas só valem para compras no cartão", path: ["installment"] });
  if (row.amount === "0.00") ctx.addIssue({ code: "custom", message: "valor zerado", path: ["amount"] });
});

export const openFinanceFileSchema = z.object({
  format: z.literal(OPEN_FINANCE_FORMAT),
  version: z.literal(OPEN_FINANCE_VERSION),
  source: z.string().trim().min(1).max(40).regex(/^[a-z0-9-]+$/u, "origem inválida"),
  institution: text(100),
  exportedAt: z.iso.datetime({ offset: true }),
  cards: z.array(cardSchema).max(10).default([]),
  transactions: z.array(transactionSchema).max(OPEN_FINANCE_MAX_TRANSACTIONS),
}).strict().superRefine((file, ctx) => {
  const cards = new Set<string>();
  file.cards.forEach((card, index) => {
    if (cards.has(card.externalId)) ctx.addIssue({ code: "custom", message: "cartão repetido", path: ["cards", index, "externalId"] });
    cards.add(card.externalId);
  });
  const ids = new Set<string>();
  file.transactions.forEach((row, index) => {
    if (ids.has(row.externalId)) ctx.addIssue({ code: "custom", message: "transação repetida", path: ["transactions", index, "externalId"] });
    ids.add(row.externalId);
    if (row.cardExternalId && !cards.has(row.cardExternalId)) ctx.addIssue({ code: "custom", message: "cartão não declarado no arquivo", path: ["transactions", index, "cardExternalId"] });
  });
});

export type OpenFinanceFile = z.infer<typeof openFinanceFileSchema>;
export type OpenFinanceTransaction = OpenFinanceFile["transactions"][number];

export type OpenFinanceParseResult =
  | { ok: true; file: OpenFinanceFile }
  | { ok: false; errors: string[] };

export function parseOpenFinanceFile(text: string): OpenFinanceParseResult {
  if (typeof text !== "string" || !text.trim()) return { ok: false, errors: ["Arquivo vazio."] };
  if (new TextEncoder().encode(text).byteLength > OPEN_FINANCE_MAX_BYTES) return { ok: false, errors: ["Arquivo maior que 100 KB. Exporte um período menor."] };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, errors: ["O arquivo não é um JSON válido."] };
  }
  const parsed = openFinanceFileSchema.safeParse(json);
  if (parsed.success) return { ok: true, file: parsed.data };
  return { ok: false, errors: parsed.error.issues.slice(0, 10).map((issue) => `${issue.path.join(".") || "arquivo"}: ${issue.message}`) };
}

/** The installment row covers this and the following installments of the bank's plan. */
export function remainingInstallments(row: Pick<OpenFinanceTransaction, "installment">): number {
  return row.installment ? row.installment.count - row.installment.number + 1 : 1;
}

export function importedDescription(row: Pick<OpenFinanceTransaction, "description" | "installment">): string {
  const description = row.description.replace(/\s+/gu, " ").trim();
  if (!row.installment || row.installment.count === 1) return description.slice(0, 300);
  const suffix = ` (parc. ${row.installment.number}/${row.installment.count})`;
  return `${description.slice(0, 300 - suffix.length)}${suffix}`;
}

/** Dedup key: all rows of one installment purchase share it; other rows use their own id. */
export function deduplicationKey(row: Pick<OpenFinanceTransaction, "externalId" | "kind" | "purchaseKey">): string {
  return row.kind === "CARD_PURCHASE" && row.purchaseKey ? `purchase:${row.purchaseKey}` : `transaction:${row.externalId}`;
}

export type BudgetPeriod = { id: string; year: number; month: number; status: "OPEN" | "CLOSED"; periodStart: string | null; periodEnd: string | null };

export type MonthRouting =
  | { ok: true; monthId: string }
  | { ok: false; reason: "NO_MONTH" | "MONTH_CLOSED" | "AMBIGUOUS" };

/** A row belongs to the budget whose financial period contains its real date. */
export function routeToMonth(date: string, months: readonly BudgetPeriod[]): MonthRouting {
  const matches = months.filter((month) => {
    const calendar = calendarPeriod(month.year, month.month);
    const start = month.periodStart ?? calendar.periodStart;
    const end = month.periodEnd ?? calendar.periodEnd;
    return date >= start && date <= end;
  });
  if (!matches.length) return { ok: false, reason: "NO_MONTH" };
  if (matches.length > 1) return { ok: false, reason: "AMBIGUOUS" };
  return matches[0].status === "OPEN" ? { ok: true, monthId: matches[0].id } : { ok: false, reason: "MONTH_CLOSED" };
}

export const SKIP_REASONS = {
  NO_MONTH: "Nenhum mês cadastrado cobre esta data.",
  MONTH_CLOSED: "O mês desta data está fechado.",
  AMBIGUOUS: "Mais de um mês cobre esta data; ajuste os períodos.",
  ALREADY_IMPORTED: "Já importado antes.",
  CARD_PAYMENT: "Pagamento de fatura: marque a fatura como paga em Cartões.",
  CARD_CREDIT: "Crédito ou estorno no cartão não é importado.",
  INTERNAL: "Movimentação automática entre conta e aplicação.",
  CARD_NOT_READY: "Cartão sem dia de fechamento; informe-o para importar as compras.",
  STATEMENT_PAID: "A fatura desta compra já está marcada como paga.",
} as const;
export type SkipReason = keyof typeof SKIP_REASONS;
