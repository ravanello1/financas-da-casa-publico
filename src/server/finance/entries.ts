import { EntryKind, MoneySource, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { audit, cashFlowWhere, entryDto, monthCategoryDto, monthDto, monthForHousehold, paymentMethodDto, requireMember, writeTransaction, type FinanceDb } from "./common";
import { canonicalMoney, centsToMoney, FinanceError, moneyToCents, normalizeName, parseDate, percentOf, validateId } from "./money";
import { startMonthOnIncome } from "./period";
import { createCreditPurchase, installmentEntryDto, installmentInclude } from "./installments";
import type { AuthorizedHouseholdContext, CreateEntryInput, EntryDto, MonthSummaryDto, UpdateEntryInput } from "./types";

type CompleteEntryInput = {
  monthId: string;
  kind: EntryKind;
  description: string;
  occurredOn: string | null;
  amount: string;
  monthCategoryId: string | null;
  paymentMethodId: string | null;
  moneySource: MoneySource;
};

function validateEntryInput(input: CompleteEntryInput, allowUnknownDate = false): { description: string; occurredOn: Date | null; amount: string } {
  if (!Object.values(EntryKind).includes(input.kind)) throw new FinanceError("INVALID_KIND", "Tipo de lançamento inválido.");
  if (!Object.values(MoneySource).includes(input.moneySource)) throw new FinanceError("INVALID_ENTRY", "Origem do saldo inválida.");
  const description = normalizeName(input.description, 300).name;
  const occurredOn = input.occurredOn === null && allowUnknownDate ? null : parseDate(input.occurredOn ?? "");
  const amount = canonicalMoney(input.amount, false);
  if (input.kind !== EntryKind.EXPENSE && (input.monthCategoryId || input.paymentMethodId)) {
    throw new FinanceError("INVALID_ENTRY", "Entrada ou investimento não pode usar categoria de gasto ou método de pagamento.");
  }
  if (input.kind === EntryKind.INVESTMENT && input.moneySource !== MoneySource.CASH) throw new FinanceError("INVALID_ENTRY", "Investimentos usam o saldo de salário e entradas.");
  if (input.kind === EntryKind.EXPENSE && (!input.monthCategoryId || !input.paymentMethodId)) {
    throw new FinanceError("INVALID_ENTRY", "Gasto exige categoria e método de pagamento.");
  }
  return { description, occurredOn, amount };
}

async function ensureExpenseReferences(
  db: FinanceDb,
  context: AuthorizedHouseholdContext,
  input: CompleteEntryInput,
  existing?: { monthCategoryId: string | null; paymentMethodId: string | null },
): Promise<MoneySource> {
  if (input.kind !== EntryKind.EXPENSE) return input.moneySource;
  validateId(input.monthCategoryId!);
  validateId(input.paymentMethodId!);
  const [category, method] = await Promise.all([
    db.monthCategory.findFirst({ where: { id: input.monthCategoryId!, monthId: input.monthId, householdId: context.householdId }, select: { id: true, active: true, normalizedName: true } }),
    db.paymentMethod.findFirst({ where: { id: input.paymentMethodId!, householdId: context.householdId }, select: { id: true, active: true, normalizedName: true } }),
  ]);
  if (!category || !method || (!category.active && existing?.monthCategoryId !== category.id) || (!method.active && existing?.paymentMethodId !== method.id)) {
    throw new FinanceError("INVALID_REFERENCE", "Categoria ou método não pertence a este mês e família, ou está arquivado.");
  }
  const sources = [category.normalizedName, method.normalizedName].filter((name) => name === "va" || name === "vr");
  if (new Set(sources).size > 1) throw new FinanceError("INVALID_ENTRY", "Categoria e método devem usar o mesmo benefício.");
  return sources[0] === "va" ? MoneySource.VA : sources[0] === "vr" ? MoneySource.VR : MoneySource.CASH;
}

export async function listEntries(context: AuthorizedHouseholdContext, monthId: string): Promise<EntryDto[]> {
  await requireMember(prisma, context);
  await monthForHousehold(prisma, context, monthId);
  const entries = await prisma.entry.findMany({
    where: { householdId: context.householdId, monthId, deletedAt: null },
    orderBy: [{ occurredOn: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }, { id: "desc" }],
    include: installmentInclude,
  });
  return entries.map(installmentEntryDto);
}

export async function createEntry(context: AuthorizedHouseholdContext, input: CreateEntryInput): Promise<EntryDto> {
  if (input.startsFinancialMonth && input.kind !== EntryKind.INCOME) {
    throw new FinanceError("INVALID_ENTRY", "Somente uma entrada pode definir o início do mês financeiro.");
  }
  const complete: CompleteEntryInput = { ...input, moneySource: input.moneySource ?? MoneySource.CASH, monthCategoryId: input.monthCategoryId ?? null, paymentMethodId: input.paymentMethodId ?? null };
  const fields = validateEntryInput(complete);
  return writeTransaction(async (db) => {
    await requireMember(db, context);
    const month = await monthForHousehold(db, context, input.monthId, true);
    const moneySource = await ensureExpenseReferences(db, context, complete);
    const method = complete.paymentMethodId ? await db.paymentMethod.findUnique({ where: { id: complete.paymentMethodId } }) : null;
    if (input.kind === EntryKind.EXPENSE && method?.normalizedName === "crédito") {
      if (moneySource !== MoneySource.CASH) throw new FinanceError("INVALID_ENTRY", "Compras no crédito usam o saldo de salário e entradas.");
      if (!input.creditCardId) throw new FinanceError("INVALID_CARD", "Selecione o cartão de crédito usado nesta compra.");
      validateId(input.creditCardId);
      const card = await db.creditCard.findFirst({ where: { id: input.creditCardId, householdId: context.householdId, active: true } });
      if (!card) throw new FinanceError("INVALID_CARD", "Cartão não encontrado nesta família.");
      const category = await db.monthCategory.findUniqueOrThrow({ where: { id: complete.monthCategoryId! } });
      return createCreditPurchase(db, context, month, {
        description: fields.description, purchasedOn: fields.occurredOn!, amount: fields.amount,
        categoryName: category.name, categoryNormalizedName: category.normalizedName,
        paymentMethodId: method.id, count: input.installmentCount ?? 1,
        creditCardId: card.id,
      });
    }
    if (input.installmentCount !== undefined || input.creditCardId !== undefined) throw new FinanceError("INVALID_INSTALLMENTS", "Cartões e parcelamento estão disponíveis apenas para saídas no crédito.");
    const entry = await db.entry.create({ data: { householdId: context.householdId, monthId: input.monthId, kind: input.kind, moneySource, description: fields.description, occurredOn: fields.occurredOn, amount: fields.amount, monthCategoryId: complete.monthCategoryId, paymentMethodId: complete.paymentMethodId } });
    await audit(db, context, "ENTRY_CREATED", "entry", entry.id, { monthId: entry.monthId, kind: entry.kind, amount: entry.amount.toFixed(2) });
    if (input.startsFinancialMonth) await startMonthOnIncome(db, context, month, input.occurredOn);
    return entryDto(entry);
  });
}

export async function updateEntry(context: AuthorizedHouseholdContext, entryId: string, patch: UpdateEntryInput): Promise<EntryDto> {
  validateId(entryId);
  if (Object.keys(patch).length === 0) throw new FinanceError("EMPTY_UPDATE", "Nenhuma alteração informada.");
  return writeTransaction(async (db) => {
    await requireMember(db, context);
    const existing = await db.entry.findFirst({ where: { id: entryId, householdId: context.householdId, deletedAt: null }, include: installmentInclude });
    if (!existing) throw new FinanceError("NOT_FOUND", "Lançamento não encontrado.", 404);
    if (existing.creditStatementId) throw new FinanceError("STATEMENT_PAYMENT_MANAGED", "Altere o pagamento na aba Faturas do cartão.");
    const month = await monthForHousehold(db, context, existing.monthId, true);
    const kind = patch.kind ?? existing.kind;
    const complete: CompleteEntryInput = {
      monthId: existing.monthId,
      kind,
      description: patch.description ?? existing.description,
      occurredOn: patch.occurredOn ?? existing.occurredOn?.toISOString().slice(0, 10) ?? null,
      amount: patch.amount ?? existing.amount.toFixed(2),
      moneySource: patch.moneySource ?? (kind === EntryKind.INVESTMENT ? MoneySource.CASH : kind === existing.kind ? existing.moneySource : MoneySource.CASH),
      monthCategoryId: kind !== EntryKind.EXPENSE ? null : (patch.monthCategoryId === undefined ? existing.monthCategoryId : patch.monthCategoryId),
      paymentMethodId: kind !== EntryKind.EXPENSE ? null : (patch.paymentMethodId === undefined ? existing.paymentMethodId : patch.paymentMethodId),
    };
    const fields = validateEntryInput(complete, existing.occurredOn === null && patch.occurredOn === undefined);
    if (existing.creditInstallment && (kind !== EntryKind.EXPENSE || complete.amount !== existing.amount.toFixed(2) || complete.paymentMethodId !== existing.paymentMethodId || (patch.creditCardId !== undefined && patch.creditCardId !== existing.creditInstallment.purchase.creditCardId) || (patch.installmentCount !== undefined && patch.installmentCount !== existing.creditInstallment.purchase.installmentCount))) {
      throw new FinanceError("INSTALLMENT_TERMS_LOCKED", "O valor, o método e a quantidade de parcelas pertencem à compra original.");
    }
    if (!existing.creditInstallment && patch.installmentCount !== undefined) {
      throw new FinanceError("INVALID_INSTALLMENTS", "Cadastre uma nova compra para criar um parcelamento.");
    }
    if (patch.startsFinancialMonth && (kind !== EntryKind.INCOME || !complete.occurredOn)) {
      throw new FinanceError("INVALID_ENTRY", "Informe a data de recebimento de uma entrada para iniciar o mês financeiro.");
    }
    const moneySource = await ensureExpenseReferences(db, context, complete, existing);
    if (existing.creditInstallment && moneySource !== MoneySource.CASH) throw new FinanceError("INVALID_ENTRY", "Compras no crédito usam o saldo de salário e entradas.");
    if (!existing.creditInstallment && kind === EntryKind.EXPENSE && (existing.kind !== EntryKind.EXPENSE || complete.paymentMethodId !== existing.paymentMethodId) && !patch.creditCardId) {
      const method = await db.paymentMethod.findUnique({ where: { id: complete.paymentMethodId! } });
      if (method?.normalizedName === "crédito") throw new FinanceError("INVALID_CARD", "Selecione o cartão para converter este lançamento em uma compra no crédito.");
    }
    const updated = await db.entry.update({
      where: { id: entryId, householdId: context.householdId },
      data: { kind, moneySource, description: fields.description, occurredOn: fields.occurredOn, amount: fields.amount, monthCategoryId: complete.monthCategoryId, paymentMethodId: complete.paymentMethodId },
      include: installmentInclude,
    });
    await audit(db, context, "ENTRY_UPDATED", "entry", entryId, { before: entryDto(existing), after: entryDto(updated) });
    if (!existing.creditInstallment && patch.creditCardId !== undefined) {
      validateId(patch.creditCardId);
      const [card, method, category] = await Promise.all([
        db.creditCard.findFirst({ where: { id: patch.creditCardId, householdId: context.householdId, active: true } }),
        db.paymentMethod.findFirst({ where: { id: complete.paymentMethodId ?? "00000000-0000-0000-0000-000000000000", householdId: context.householdId } }),
        db.monthCategory.findFirst({ where: { id: complete.monthCategoryId ?? "00000000-0000-0000-0000-000000000000", monthId: month.id, householdId: context.householdId } }),
      ]);
      if (!card || kind !== EntryKind.EXPENSE || method?.normalizedName !== "crédito" || moneySource !== MoneySource.CASH || !category || !fields.occurredOn) throw new FinanceError("INVALID_CARD", "Vincule o cartão a uma saída no crédito com categoria e data.");
      return createCreditPurchase(db, context, month, {
        firstEntryId: updated.id, creditCardId: card.id, paymentMethodId: method.id,
        description: fields.description, purchasedOn: fields.occurredOn, amount: fields.amount,
        categoryName: category.name, categoryNormalizedName: category.normalizedName, count: 1,
      });
    }
    if (patch.startsFinancialMonth) await startMonthOnIncome(db, context, month, complete.occurredOn!);
    return installmentEntryDto(updated);
  });
}

export async function deleteEntry(context: AuthorizedHouseholdContext, entryId: string): Promise<void> {
  validateId(entryId);
  await writeTransaction(async (db) => {
    await requireMember(db, context);
    const existing = await db.entry.findFirst({ where: { id: entryId, householdId: context.householdId, deletedAt: null } });
    if (!existing) throw new FinanceError("NOT_FOUND", "Lançamento não encontrado.", 404);
    if (existing.creditStatementId) throw new FinanceError("STATEMENT_PAYMENT_MANAGED", "Desmarque Fatura paga para desfazer este pagamento.");
    await monthForHousehold(db, context, existing.monthId, true);
    if (existing.creditInstallmentId) {
      const installment = await db.creditInstallment.findUniqueOrThrow({ where: { id: existing.creditInstallmentId }, include: { statement: true } });
      if (installment.statement?.paidAt) throw new FinanceError("STATEMENT_PAID", "Desmarque Fatura paga antes de excluir uma compra desta fatura.");
    }
    await db.entry.update({ where: { id: entryId, householdId: context.householdId }, data: { deletedAt: new Date() } });
    if (existing.creditInstallmentId) await db.creditInstallment.update({ where: { id: existing.creditInstallmentId, householdId: context.householdId }, data: { deletedAt: new Date(), paidAt: null } });
    await audit(db, context, "ENTRY_DELETED", "entry", entryId, { before: entryDto(existing) });
  });
}

export async function getMonthSummary(context: AuthorizedHouseholdContext, monthId: string): Promise<MonthSummaryDto> {
  validateId(monthId);
  return prisma.$transaction(async (db) => {
    await requireMember(db, context);
    const month = await monthForHousehold(db, context, monthId);
    const [entries, categories, methods, creditEntries] = await Promise.all([
      db.entry.findMany({ where: { householdId: context.householdId, monthId, deletedAt: null, ...cashFlowWhere }, select: { kind: true, moneySource: true, amount: true, monthCategoryId: true, paymentMethodId: true } }),
      db.monthCategory.findMany({ where: { householdId: context.householdId, monthId }, orderBy: [{ position: "asc" }, { name: "asc" }] }),
      db.paymentMethod.findMany({ where: { householdId: context.householdId }, orderBy: { name: "asc" } }),
      db.entry.findMany({ where: { householdId: context.householdId, monthId, deletedAt: null, creditInstallmentId: { not: null } }, orderBy: { createdAt: "desc" }, include: installmentInclude }),
    ]);
    let incomeCents = 0n;
    let expenseCents = 0n;
    let investmentCents = 0n;
    let cashIncomeCents = 0n;
    let benefitsIncomeCents = 0n;
    let cashExpenseCents = 0n;
    let benefitsExpenseCents = 0n;
    const categorySpent = new Map<string, bigint>();
    const methodSpent = new Map<string, bigint>();
    for (const entry of entries) {
      const cents = moneyToCents(entry.amount.toFixed(2));
      if (entry.kind === EntryKind.INCOME) {
        incomeCents += cents;
        if (entry.moneySource === MoneySource.CASH) cashIncomeCents += cents;
        else benefitsIncomeCents += cents;
      } else if (entry.kind === EntryKind.INVESTMENT) {
        investmentCents += cents;
      } else {
        expenseCents += cents;
        if (entry.moneySource === MoneySource.CASH) cashExpenseCents += cents;
        else benefitsExpenseCents += cents;
        if (entry.monthCategoryId) categorySpent.set(entry.monthCategoryId, (categorySpent.get(entry.monthCategoryId) ?? 0n) + cents);
        if (entry.paymentMethodId) methodSpent.set(entry.paymentMethodId, (methodSpent.get(entry.paymentMethodId) ?? 0n) + cents);
      }
    }
    return {
      month: monthDto(month),
      income: centsToMoney(incomeCents),
      expense: centsToMoney(expenseCents),
      balance: centsToMoney(incomeCents - expenseCents - investmentCents),
      usagePercent: percentOf(expenseCents + investmentCents, incomeCents),
      investment: centsToMoney(investmentCents),
      cashIncome: centsToMoney(cashIncomeCents),
      benefitsIncome: centsToMoney(benefitsIncomeCents),
      cashBalance: centsToMoney(cashIncomeCents - cashExpenseCents - investmentCents),
      benefitsBalance: centsToMoney(benefitsIncomeCents - benefitsExpenseCents),
      categories: categories.map((category) => ({ ...monthCategoryDto(category), spent: centsToMoney(categorySpent.get(category.id) ?? 0n) })),
      paymentMethods: methods.map((method) => ({ ...paymentMethodDto(method), spent: centsToMoney(methodSpent.get(method.id) ?? 0n) })),
      creditEntries: creditEntries.map(installmentEntryDto),
    };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}
