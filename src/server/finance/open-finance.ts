import { createHash } from "node:crypto";
import { EntryKind, MoneySource, Prisma, type CreditCard } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { firstStatement, statementDates } from "@/lib/finance/credit-statement";
import {
  deduplicationKey, importedDescription, parseOpenFinanceFile, remainingInstallments, routeToMonth, SKIP_REASONS,
  type BudgetPeriod, type OpenFinanceFile, type OpenFinanceTransaction, type SkipReason,
} from "@/lib/finance/open-finance";
import { audit, requireMember, writeTransaction } from "./common";
import { createCreditPurchase } from "./installments";
import { centsToMoney, FinanceError, moneyToCents, normalizeName, parseDate, validateId } from "./money";
import { attachUnassignedStatements } from "./statements";
import type { AuthorizedHouseholdContext } from "./types";

/** How the user wants each card of the file to be handled. */
export type OpenFinanceCardChoice = { creditCardId?: string; closingDay?: number };
export type OpenFinanceImportInput = { text: string; cards?: Record<string, OpenFinanceCardChoice> };

type RowAction = "INCOME" | "EXPENSE" | "CARD_PURCHASE" | "SKIP";

export type OpenFinancePreviewRow = {
  externalId: string; date: string; description: string; amount: string; direction: "INFLOW" | "OUTFLOW";
  action: RowAction; reason?: string; monthId?: string; installments?: number; total?: string;
};

export type OpenFinancePreviewCard = {
  externalId: string; label: string; limit: string; closingDay: number | null;
  /** LINKED: imported before; CHOOSE: the user picks an existing card or creates a new one. */
  status: "LINKED" | "CHOOSE"; creditCardId: string | null;
};

export type OpenFinancePreview = {
  institution: string; source: string; fileHash: string;
  cards: OpenFinancePreviewCard[];
  existingCards: { id: string; label: string; closingDay: number | null }[];
  months: { id: string; label: string }[];
  rows: OpenFinancePreviewRow[];
  totals: { income: string; expense: string; cardPurchases: string; imported: number; skipped: number };
};

export type OpenFinanceCommitResult = { createdEntries: number; createdPurchases: number; createdCards: number; updatedCards: number; skipped: number };

type Db = Prisma.TransactionClient;

type ResolvedCard = { externalId: string; card: CreditCard | null; closingDay: number | null; status: "LINKED" | "CHOOSE" };

export type Plan = {
  file: OpenFinanceFile; fileHash: string; months: BudgetPeriod[];
  cards: Map<string, ResolvedCard>;
  existingCards: CreditCard[];
  rows: { row: OpenFinanceTransaction; action: RowAction; reason?: SkipReason; monthId?: string }[];
};

const cardLabel = (card: Pick<CreditCard, "bankName" | "name">) => [card.bankName, card.name].filter(Boolean).join(" · ");
const monthLabel = (month: Pick<BudgetPeriod, "year" | "month">) => new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(month.year, month.month - 1, 1)));

function parseInput(input: OpenFinanceImportInput): { file: OpenFinanceFile; fileHash: string } {
  if (!input || typeof input.text !== "string") throw new FinanceError("INVALID_FILE", "Envie o arquivo exportado do Open Finance.");
  const parsed = parseOpenFinanceFile(input.text);
  if (!parsed.ok) throw new FinanceError("INVALID_FILE", `Arquivo inválido. ${parsed.errors.join(" ")}`, 422);
  return { file: parsed.file, fileHash: createHash("sha256").update(input.text).digest("hex") };
}

function validateChoices(choices: Record<string, OpenFinanceCardChoice> | undefined) {
  for (const choice of Object.values(choices ?? {})) {
    if (choice.creditCardId !== undefined) validateId(choice.creditCardId);
    if (choice.closingDay !== undefined && (!Number.isInteger(choice.closingDay) || choice.closingDay < 1 || choice.closingDay > 31)) {
      throw new FinanceError("INVALID_CARD", "Informe um dia de fechamento entre 1 e 31.");
    }
  }
}

/** Sorting keeps the lowest installment of each purchase first, so it defines the purchase. */
function orderedRows(file: OpenFinanceFile) {
  return [...file.transactions].sort((a, b) => a.date.localeCompare(b.date)
    || (a.installment?.number ?? 1) - (b.installment?.number ?? 1)
    || a.externalId.localeCompare(b.externalId));
}

function statementCycles(row: OpenFinanceTransaction, closingDay: number) {
  const first = firstStatement(row.date, closingDay);
  return Array.from({ length: remainingInstallments(row) }, (_, index) => statementDates(first.year, first.month + index, closingDay));
}

/** Builds the import plan for an already validated file; shared by file uploads and the inbox. */
export async function buildPlan(db: Db, context: AuthorizedHouseholdContext, parsed: { file: OpenFinanceFile; fileHash: string }, choices?: Record<string, OpenFinanceCardChoice>): Promise<Plan> {
  const { file, fileHash } = parsed;
  const input = { cards: choices };
  validateChoices(input.cards);
  const [monthRows, existingCards, records] = await Promise.all([
    db.month.findMany({ where: { householdId: context.householdId }, orderBy: [{ year: "asc" }, { month: "asc" }] }),
    db.creditCard.findMany({ where: { householdId: context.householdId, active: true }, orderBy: [{ bankName: "asc" }, { createdAt: "asc" }] }),
    db.externalRecord.findMany({ where: { householdId: context.householdId, source: file.source, externalId: { in: [
      ...file.cards.map((card) => `card:${card.externalId}`),
      ...file.transactions.map(deduplicationKey),
    ] } } }),
  ]);
  const months: BudgetPeriod[] = monthRows.map((month) => ({
    id: month.id, year: month.year, month: month.month, status: month.status,
    periodStart: month.periodStart?.toISOString().slice(0, 10) ?? null, periodEnd: month.periodEnd?.toISOString().slice(0, 10) ?? null,
  }));
  const recorded = new Map(records.map((record) => [record.externalId, record]));
  const cardsById = new Map(existingCards.map((card) => [card.id, card]));

  const cards = new Map<string, ResolvedCard>();
  for (const fileCard of file.cards) {
    const linked = recorded.get(`card:${fileCard.externalId}`);
    const choice = input.cards?.[fileCard.externalId];
    const card = linked ? cardsById.get(linked.entityId) ?? null : choice?.creditCardId ? cardsById.get(choice.creditCardId) ?? null : null;
    if (choice?.creditCardId && !card) throw new FinanceError("INVALID_CARD", "Cartão não encontrado nesta família.", 404);
    const closingDay = card?.closingDay ?? choice?.closingDay ?? fileCard.closingDay ?? null;
    cards.set(fileCard.externalId, { externalId: fileCard.externalId, card, closingDay, status: linked && card ? "LINKED" : "CHOOSE" });
  }

  const statements = await db.creditStatement.findMany({
    where: { householdId: context.householdId, paidAt: { not: null }, creditCardId: { in: [...cards.values()].flatMap((item) => item.card ? [item.card.id] : []) } },
    select: { creditCardId: true, year: true, month: true },
  });
  const paidCycles = new Set(statements.map((statement) => `${statement.creditCardId}:${statement.year}:${statement.month}`));

  const seen = new Set<string>();
  const rows: Plan["rows"] = [];
  for (const row of orderedRows(file)) {
    const skip = (reason: SkipReason) => rows.push({ row, action: "SKIP", reason });
    if (row.kind === "CARD_PAYMENT" || row.kind === "CARD_CREDIT" || row.kind === "INTERNAL") { skip(row.kind); continue; }
    const key = deduplicationKey(row);
    if (recorded.has(key) || seen.has(key)) { skip("ALREADY_IMPORTED"); continue; }
    const route = routeToMonth(row.date, months);
    if (!route.ok) { skip(route.reason); continue; }
    if (row.kind === "CARD_PURCHASE") {
      const resolved = cards.get(row.cardExternalId!)!;
      if (!resolved.closingDay) { skip("CARD_NOT_READY"); continue; }
      if (resolved.card && statementCycles(row, resolved.closingDay).some((cycle) => paidCycles.has(`${resolved.card!.id}:${cycle.year}:${cycle.month}`))) { skip("STATEMENT_PAID"); continue; }
      rows.push({ row, action: "CARD_PURCHASE", monthId: route.monthId });
    } else {
      rows.push({ row, action: row.direction === "INFLOW" ? "INCOME" : "EXPENSE", monthId: route.monthId });
    }
    seen.add(key);
  }
  return { file, fileHash, months, cards, existingCards, rows };
}

export function previewFromPlan(plan: Plan): OpenFinancePreview {
  let income = 0n, expense = 0n, cardPurchases = 0n, skipped = 0;
  const rows = plan.rows.map(({ row, action, reason, monthId }) => {
    const amount = moneyToCents(row.amount);
    const installments = action === "CARD_PURCHASE" ? remainingInstallments(row) : undefined;
    if (action === "INCOME") income += amount;
    else if (action === "EXPENSE") expense += amount;
    else if (action === "CARD_PURCHASE") cardPurchases += amount * BigInt(installments!);
    else skipped += 1;
    return {
      externalId: row.externalId, date: row.date, description: importedDescription(row), amount: row.amount, direction: row.direction, action,
      ...(reason ? { reason: SKIP_REASONS[reason] } : {}), ...(monthId ? { monthId } : {}),
      ...(installments ? { installments, total: centsToMoney(amount * BigInt(installments)) } : {}),
    };
  });
  return {
    institution: plan.file.institution, source: plan.file.source, fileHash: plan.fileHash,
    cards: plan.file.cards.map((fileCard) => {
      const resolved = plan.cards.get(fileCard.externalId)!;
      return { externalId: fileCard.externalId, label: [fileCard.bankName, fileCard.name].filter(Boolean).join(" · "), limit: fileCard.limit, closingDay: resolved.closingDay, status: resolved.status, creditCardId: resolved.card?.id ?? null };
    }),
    existingCards: plan.existingCards.map((card) => ({ id: card.id, label: cardLabel(card), closingDay: card.closingDay })),
    months: plan.months.map((month) => ({ id: month.id, label: monthLabel(month) })),
    rows,
    totals: { income: centsToMoney(income), expense: centsToMoney(expense), cardPurchases: centsToMoney(cardPurchases), imported: rows.length - skipped, skipped },
  };
}

/** Read-only: shows what the import would create, without writing anything. */
export async function previewOpenFinanceImport(context: AuthorizedHouseholdContext, input: OpenFinanceImportInput): Promise<OpenFinancePreview> {
  return prisma.$transaction(async (db) => {
    await requireMember(db, context);
    return previewFromPlan(await buildPlan(db, context, parseInput(input), input.cards));
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

async function methodAndCategory(db: Db, context: AuthorizedHouseholdContext, monthId: string, defaultName: "Débito" | "Crédito", wanted?: string) {
  const defaultNormalized = defaultName.toLocaleLowerCase("pt-BR");
  const method = await db.paymentMethod.findUnique({ where: { householdId_normalizedName: { householdId: context.householdId, normalizedName: defaultNormalized } } });
  if (!method) throw new FinanceError("MISSING_METHOD", `Cadastre o método de pagamento ${defaultName} antes de importar.`);
  // Bank categories are reused only when the month already has them; benefits keep their own balances.
  const normalized = wanted ? normalizeName(wanted).normalizedName : null;
  const existing = normalized && !["va", "vr", "débito", "crédito"].includes(normalized)
    ? await db.monthCategory.findFirst({ where: { monthId, householdId: context.householdId, normalizedName: normalized, active: true } })
    : null;
  const category = existing ?? await db.monthCategory.upsert({
    where: { monthId_normalizedName: { monthId, normalizedName: defaultNormalized } },
    create: { householdId: context.householdId, monthId, name: defaultName, normalizedName: defaultNormalized, position: defaultName === "Débito" ? 0 : 1 },
    update: {},
  });
  return { method, category };
}

/** Applies the reviewed plan in one serializable transaction; repeating the file creates nothing new. */
export async function commitOpenFinanceImport(context: AuthorizedHouseholdContext, input: OpenFinanceImportInput & { fileHash: string }): Promise<OpenFinanceCommitResult> {
  if (typeof input?.fileHash !== "string" || !/^[0-9a-f]{64}$/u.test(input.fileHash)) throw new FinanceError("INVALID_FILE", "Gere a prévia novamente antes de importar.");
  return writeTransaction(async (db) => {
    await requireMember(db, context);
    const plan = await buildPlan(db, context, parseInput(input), input.cards);
    if (plan.fileHash !== input.fileHash) throw new FinanceError("INVALID_FILE", "O arquivo mudou depois da prévia. Gere a prévia novamente.", 409);
    return applyPlan(db, context, plan);
  });
}

/** Writes a plan inside the caller's serializable transaction. */
export async function applyPlan(db: Db, context: AuthorizedHouseholdContext, plan: Plan, origin: "file" | "inbox" = "file"): Promise<OpenFinanceCommitResult> {
  const source = plan.file.source;
  const record = (externalId: string, entityType: "entry" | "credit_purchase" | "credit_card", entityId: string) =>
    db.externalRecord.create({ data: { householdId: context.householdId, source, externalId, entityType, entityId } });

  let createdCards = 0, updatedCards = 0;
  for (const fileCard of plan.file.cards) {
    const resolved = plan.cards.get(fileCard.externalId)!;
    if (!resolved.card) {
      // New cards need a real closing day; invoice dates are never invented.
      if (!resolved.closingDay) continue;
      const name = fileCard.name ? normalizeName(fileCard.name).name : null;
      const card = await db.creditCard.create({ data: { householdId: context.householdId, bankName: normalizeName(fileCard.bankName).name, name, limit: fileCard.limit, closingDay: resolved.closingDay, color: "#F2C500" } });
      await audit(db, context, "CREDIT_CARD_CREATED", "credit_card", card.id, { bankName: card.bankName, name, limit: fileCard.limit, color: card.color, source });
      await record(`card:${fileCard.externalId}`, "credit_card", card.id);
      resolved.card = card;
      createdCards += 1;
      continue;
    }
    const data = {
      ...(resolved.card.limit.toFixed(2) !== fileCard.limit ? { limit: fileCard.limit } : {}),
      ...(!resolved.card.closingDay && resolved.closingDay ? { closingDay: resolved.closingDay } : {}),
    };
    if (Object.keys(data).length) {
      const card = await db.creditCard.update({ where: { id: resolved.card.id, householdId: context.householdId }, data });
      if (data.closingDay) await attachUnassignedStatements(db, context, card);
      await audit(db, context, "CREDIT_CARD_UPDATED", "credit_card", card.id, { ...data, source });
      resolved.card = card;
      updatedCards += 1;
    }
    if (resolved.status === "CHOOSE") await record(`card:${fileCard.externalId}`, "credit_card", resolved.card.id);
  }

  const monthsById = new Map((await db.month.findMany({ where: { householdId: context.householdId, status: "OPEN" } })).map((month) => [month.id, month]));
  let createdEntries = 0, createdPurchases = 0;
  const references = new Map<string, ReturnType<typeof methodAndCategory>>();
  const referencesFor = (monthId: string, defaultName: "Débito" | "Crédito", wanted?: string) => {
    const key = `${monthId}:${defaultName}:${wanted ? normalizeName(wanted).normalizedName : ""}`;
    if (!references.has(key)) references.set(key, methodAndCategory(db, context, monthId, defaultName, wanted));
    return references.get(key)!;
  };
  for (const { row, action, monthId } of plan.rows) {
    if (action === "SKIP") continue;
    const month = monthsById.get(monthId!);
    if (!month) throw new FinanceError("MONTH_CLOSED", "Um mês foi fechado durante a importação. Gere a prévia novamente.", 409);
    const description = importedDescription(row);
    if (action === "CARD_PURCHASE") {
      const card = plan.cards.get(row.cardExternalId!)!.card!;
      const { method, category } = await referencesFor(month.id, "Crédito", row.category);
      const entry = await createCreditPurchase(db, context, month, {
        description, purchasedOn: parseDate(row.date), amount: row.amount, count: remainingInstallments(row),
        categoryName: category.name, categoryNormalizedName: category.normalizedName, paymentMethodId: method.id, creditCardId: card.id,
      });
      await record(deduplicationKey(row), "credit_purchase", entry.installment!.purchaseId);
      createdPurchases += 1;
      continue;
    }
    const expense = action === "EXPENSE";
    const debit = expense ? await referencesFor(month.id, "Débito", row.category) : null;
    const entry = await db.entry.create({ data: {
      householdId: context.householdId, monthId: month.id, kind: expense ? EntryKind.EXPENSE : EntryKind.INCOME, moneySource: MoneySource.CASH,
      description, occurredOn: parseDate(row.date), amount: row.amount,
      monthCategoryId: debit?.category.id ?? null, paymentMethodId: debit?.method.id ?? null,
    } });
    await audit(db, context, "ENTRY_CREATED", "entry", entry.id, { monthId: month.id, kind: entry.kind, amount: row.amount, source });
    await record(deduplicationKey(row), "entry", entry.id);
    createdEntries += 1;
  }
  const skipped = plan.rows.filter((item) => item.action === "SKIP").length;
  await audit(db, context, "OPEN_FINANCE_IMPORTED", "household", context.householdId, {
    source, institution: plan.file.institution, fileHash: plan.fileHash, createdEntries, createdPurchases, createdCards, updatedCards, skipped,
    ...(origin === "inbox" ? { origin } : {}),
  });
  return { createdEntries, createdPurchases, createdCards, updatedCards, skipped };
}
