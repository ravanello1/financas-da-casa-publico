import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { audit, monthForHousehold, requireMember, writeTransaction } from "./common";
import { canonicalMoney, centsToMoney, FinanceError, moneyToCents, normalizeName, validateId } from "./money";
import type { AuthorizedHouseholdContext, CreditCardSummaryDto } from "./types";
import { attachUnassignedStatements } from "./statements";

export async function saveCreditCard(context: AuthorizedHouseholdContext, input: { id?: string; bankName: string; name?: string; limit: string; color: string; closingDay?: number }) {
  const bankName = normalizeName(input.bankName).name;
  const name = input.name?.trim() ? normalizeName(input.name).name : null;
  const limit = canonicalMoney(input.limit, false);
  if (!/^#[0-9a-f]{6}$/i.test(input.color)) throw new FinanceError("INVALID_CARD", "Escolha uma cor válida para o cartão.");
  if (input.id) validateId(input.id);
  if (input.closingDay !== undefined && (!Number.isInteger(input.closingDay) || input.closingDay < 1 || input.closingDay > 31)) throw new FinanceError("INVALID_CARD", "Informe um dia de fechamento entre 1 e 31.");
  if (!input.id && input.closingDay === undefined) throw new FinanceError("CARD_CLOSING_REQUIRED", "Informe o dia de fechamento do cartão.");
  return writeTransaction(async (db) => {
    await requireMember(db, context);
    if (input.id && !await db.creditCard.findFirst({ where: { id: input.id, householdId: context.householdId } })) throw new FinanceError("NOT_FOUND", "Cartão não encontrado.", 404);
    const data = { bankName, name, limit, color: input.color.toUpperCase(), ...(input.closingDay !== undefined ? { closingDay: input.closingDay } : {}) };
    const card = input.id ? await db.creditCard.update({ where: { id: input.id, householdId: context.householdId }, data }) : await db.creditCard.create({ data: { householdId: context.householdId, ...data } });
    if (card.closingDay) await attachUnassignedStatements(db, context, card);
    await audit(db, context, input.id ? "CREDIT_CARD_UPDATED" : "CREDIT_CARD_CREATED", "credit_card", card.id, { bankName, name, limit, color: data.color });
    return { id: card.id, bankName: card.bankName, name: card.name, limit: card.limit.toFixed(2), color: card.color, closingDay: card.closingDay };
  });
}

/** Available credit includes obligations in budgets that have not been created. */
export async function getCreditCardSummary(context: AuthorizedHouseholdContext, monthId?: string): Promise<CreditCardSummaryDto> {
  return prisma.$transaction(async (db) => {
    await requireMember(db, context);
    if (monthId) await monthForHousehold(db, context, monthId);
    const [cards, obligations, monthlyEntries] = await Promise.all([
      db.creditCard.findMany({ where: { householdId: context.householdId, active: true }, orderBy: [{ bankName: "asc" }, { createdAt: "asc" }] }),
      db.creditInstallment.findMany({ where: { householdId: context.householdId, paidAt: null, deletedAt: null }, select: { purchase: { select: { creditCardId: true, installmentAmount: true } } } }),
      monthId ? db.entry.findMany({ where: { householdId: context.householdId, monthId, deletedAt: null, creditInstallmentId: { not: null } }, select: { amount: true, monthCategory: { select: { name: true } }, creditInstallment: { select: { purchase: { select: { creditCardId: true } } } } } }) : Promise.resolve([]),
    ]);
    const usedByCard = new Map<string, bigint>();
    for (const { purchase } of obligations) usedByCard.set(purchase.creditCardId, (usedByCard.get(purchase.creditCardId) ?? 0n) + moneyToCents(purchase.installmentAmount.toFixed(2)));
    const monthlyByCard = new Map<string, bigint>();
    const categoriesByCard = new Map<string, Map<string, bigint>>();
    for (const entry of monthlyEntries) {
      const cardId = entry.creditInstallment!.purchase.creditCardId;
      const amount = moneyToCents(entry.amount.toFixed(2));
      monthlyByCard.set(cardId, (monthlyByCard.get(cardId) ?? 0n) + amount);
      const categories = categoriesByCard.get(cardId) ?? new Map<string, bigint>();
      const category = entry.monthCategory?.name ?? "Sem categoria";
      categories.set(category, (categories.get(category) ?? 0n) + amount);
      categoriesByCard.set(cardId, categories);
    }
    let totalLimit = 0n;
    let totalUsed = 0n;
    const cardViews = cards.map((card) => {
        const limit = moneyToCents(card.limit.toFixed(2));
        const used = usedByCard.get(card.id) ?? 0n;
        const monthly = monthlyByCard.get(card.id) ?? 0n;
        totalLimit += limit; totalUsed += used;
        return {
          id: card.id, bankName: card.bankName, name: card.name, color: card.color, closingDay: card.closingDay,
          limit: centsToMoney(limit), used: centsToMoney(used), available: centsToMoney(limit - used), monthlyExpense: centsToMoney(monthly),
          categories: [...(categoriesByCard.get(card.id) ?? new Map<string, bigint>()).entries()]
            .sort((a, b) => a[1] > b[1] ? -1 : a[1] < b[1] ? 1 : a[0].localeCompare(b[0], "pt-BR"))
            .map(([name, amount]) => ({ name, amount: centsToMoney(amount), percent: monthly ? Number((amount * 10000n + monthly / 2n) / monthly) / 100 : 0 })),
        };
      });
    return {
      cards: cardViews, limit: centsToMoney(totalLimit), used: centsToMoney(totalUsed), available: centsToMoney(totalLimit - totalUsed),
    };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}
