import { Prisma, type CreditCard, type CreditInstallment, type CreditPurchase } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { firstStatement, statementDates, todayInBrazil } from "@/lib/finance/credit-statement";
import { audit, monthDto, monthForHousehold, requireMember, writeTransaction } from "./common";
import { canonicalMoney, centsToMoney, FinanceError, moneyToCents, parseDate, validateId } from "./money";
import type { AuthorizedHouseholdContext, CreditStatementDto } from "./types";

type ScheduledInstallment = CreditInstallment & { purchase: CreditPurchase };

/** Assign a complete schedule in batches, without creating financial budgets. */
export async function attachStatements(db: Prisma.TransactionClient, context: AuthorizedHouseholdContext, card: CreditCard, installments: ScheduledInstallment[]) {
  if (!installments.length) return;
  if (!card.closingDay) throw new FinanceError("CARD_CLOSING_REQUIRED", "Informe o dia de fechamento deste cartão em Ajustes.");
  const existing = await db.creditStatement.findMany({ where: { householdId: context.householdId, creditCardId: card.id } });
  const key = (year: number, month: number) => `${year}:${month}`;
  const existingByCycle = new Map(existing.map((statement) => [key(statement.year, statement.month), statement]));
  const cycles = new Map<string, ReturnType<typeof statementDates>>();
  const assignments = new Map<string, string>();
  for (const installment of installments) {
    const purchaseDate = installment.purchase.purchasedOn.toISOString().slice(0, 10);
    let first = firstStatement(purchaseDate, card.closingDay);
    // Dates on an existing invoice are immutable even after editing the card.
    const sameMonth = existingByCycle.get(key(installment.purchase.purchasedOn.getUTCFullYear(), installment.purchase.purchasedOn.getUTCMonth() + 1));
    if (sameMonth && sameMonth.closingOn >= installment.purchase.purchasedOn) first = statementDates(sameMonth.year, sameMonth.month, card.closingDay);
    else if (sameMonth && first.month === sameMonth.month && first.year === sameMonth.year) first = statementDates(first.year, first.month + 1, card.closingDay);
    const cycle = statementDates(first.year, first.month + installment.number - 1, card.closingDay);
    if (cycle.year < 1900 || cycle.dueOn.getUTCFullYear() > 2100) throw new FinanceError("INVALID_INSTALLMENTS", "As faturas precisam estar entre janeiro de 1900 e dezembro de 2100.");
    const cycleKey = key(cycle.year, cycle.month);
    if (existingByCycle.get(cycleKey)?.paidAt) throw new FinanceError("STATEMENT_PAID", "Esta compra pertence a uma fatura já paga. Desmarque Fatura paga antes de incluir a compra.");
    cycles.set(cycleKey, cycle);
    assignments.set(installment.id, cycleKey);
  }
  await db.creditStatement.createMany({ data: [...cycles.values()].map((cycle) => ({ householdId: context.householdId, creditCardId: card.id, ...cycle })), skipDuplicates: true });
  const statements = await db.creditStatement.findMany({ where: { householdId: context.householdId, creditCardId: card.id, OR: [...cycles.values()].map(({ year, month }) => ({ year, month })) }, select: { id: true, year: true, month: true, paidAt: true } });
  if (statements.some((statement) => statement.paidAt)) throw new FinanceError("STATEMENT_PAID", "A fatura já foi paga. Reabra o pagamento antes de incluir a compra.");
  const ids = new Map(statements.map((statement) => [key(statement.year, statement.month), statement.id]));
  const values = [...assignments].map(([installmentId, cycle]) => Prisma.sql`(${installmentId}::uuid, ${ids.get(cycle)!}::uuid)`);
  await db.$executeRaw(Prisma.sql`
    UPDATE credit_installments AS installment SET statement_id = schedule.statement_id
    FROM (VALUES ${Prisma.join(values)}) AS schedule(installment_id, statement_id)
    WHERE installment.id = schedule.installment_id AND installment.household_id = ${context.householdId}::uuid
      AND installment.statement_id IS NULL AND installment.deleted_at IS NULL AND installment.paid_at IS NULL
  `);
}

export async function attachUnassignedStatements(db: Prisma.TransactionClient, context: AuthorizedHouseholdContext, card: CreditCard) {
  const pending = await db.creditInstallment.findMany({
    where: { householdId: context.householdId, statementId: null, paidAt: null, deletedAt: null, purchase: { creditCardId: card.id }, OR: [{ entry: { is: null } }, { entry: { month: { status: "OPEN" } } }] },
    include: { purchase: true },
  });
  await attachStatements(db, context, card, pending);
}

export async function listCreditStatements(context: AuthorizedHouseholdContext): Promise<CreditStatementDto[]> {
  return prisma.$transaction(async (db) => {
    await requireMember(db, context);
    const statements = await db.creditStatement.findMany({
      where: { householdId: context.householdId, creditCard: { active: true } }, orderBy: [{ dueOn: "asc" }, { creditCardId: "asc" }],
      include: {
        creditCard: { select: { bankName: true, name: true, color: true } },
        installments: { where: { deletedAt: null }, orderBy: [{ purchase: { createdAt: "asc" } }, { number: "asc" }], include: { purchase: { select: { description: true, installmentAmount: true, installmentCount: true, categoryName: true } }, entry: { select: { description: true, monthCategory: { select: { name: true } } } } } },
        paymentEntry: { select: { monthId: true, deletedAt: true, occurredOn: true, month: { select: { year: true, month: true, status: true } } } },
      },
    });
    return statements.filter((statement) => statement.installments.length || statement.paidAt).map((statement) => {
      const total = statement.installments.reduce((amount, item) => amount + moneyToCents(item.purchase.installmentAmount.toFixed(2)), 0n);
      return {
        id: statement.id, cardId: statement.creditCardId, cardLabel: [statement.creditCard.bankName, statement.creditCard.name].filter(Boolean).join(" · "), color: statement.creditCard.color,
        year: statement.year, month: statement.month, closingOn: statement.closingOn.toISOString().slice(0, 10), dueOn: statement.dueOn.toISOString().slice(0, 10),
        total: statement.paidAmount?.toFixed(2) ?? centsToMoney(total), paid: Boolean(statement.paidAt),
        paymentMonth: statement.paymentEntry && !statement.paymentEntry.deletedAt ? { id: statement.paymentEntry.monthId, ...statement.paymentEntry.month } : null,
        paymentOn: statement.paymentEntry?.occurredOn?.toISOString().slice(0, 10) ?? null,
        items: statement.installments.map((item) => ({ id: item.id, description: item.entry?.description ?? item.purchase.description, category: item.entry?.monthCategory?.name ?? item.purchase.categoryName, amount: item.purchase.installmentAmount.toFixed(2), number: item.number, count: item.purchase.installmentCount })),
      };
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

export async function setCreditStatementPaid(context: AuthorizedHouseholdContext, input: { statementId: string; monthId: string; paid: boolean; paymentOn?: string }) {
  validateId(input.statementId);
  validateId(input.monthId);
  if (typeof input.paid !== "boolean") throw new FinanceError("INVALID_ENTRY", "Status de pagamento inválido.");
  const occurredOn = input.paid ? parseDate(input.paymentOn ?? todayInBrazil()) : null;
  return writeTransaction(async (db) => {
    await requireMember(db, context);
    const month = await monthForHousehold(db, context, input.monthId, true);
    const statement = await db.creditStatement.findFirst({ where: { id: input.statementId, householdId: context.householdId }, include: { creditCard: true, paymentEntry: true, installments: { where: { deletedAt: null }, include: { purchase: true } } } });
    if (!statement) throw new FinanceError("NOT_FOUND", "Fatura não encontrada.", 404);
    if (Boolean(statement.paidAt) === input.paid) return;
    if (!input.paid) {
      if (statement.paymentEntry && !statement.paymentEntry.deletedAt) {
        await monthForHousehold(db, context, statement.paymentEntry.monthId, true);
        await db.entry.update({ where: { id: statement.paymentEntry.id }, data: { deletedAt: new Date() } });
      }
      await db.creditStatement.update({ where: { id: statement.id }, data: { paidAt: null, paidAmount: null } });
      await db.creditInstallment.updateMany({ where: { statementId: statement.id, householdId: context.householdId, deletedAt: null }, data: { paidAt: null } });
      await audit(db, context, "CREDIT_STATEMENT_UNPAID", "credit_statement", statement.id);
      return;
    }
    const cents = statement.installments.reduce((total, item) => total + moneyToCents(item.purchase.installmentAmount.toFixed(2)), 0n);
    if (!cents) throw new FinanceError("EMPTY_STATEMENT", "Esta fatura não tem compras a pagar.");
    const amount = canonicalMoney(centsToMoney(cents), false);
    const category = await db.monthCategory.upsert({ where: { monthId_normalizedName: { monthId: month.id, normalizedName: "crédito" } }, create: { householdId: context.householdId, monthId: month.id, name: "Crédito", normalizedName: "crédito", position: 1 }, update: {} });
    const cycle = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(statement.dueOn);
    const cardLabel = [statement.creditCard.bankName, statement.creditCard.name].filter(Boolean).join(" · ");
    const data = { householdId: context.householdId, monthId: month.id, creditStatementId: statement.id, kind: "EXPENSE" as const, moneySource: "CASH" as const, description: `Fatura ${cardLabel} · ${cycle}`, amount, occurredOn, monthCategoryId: category.id, paymentMethodId: statement.installments[0].purchase.paymentMethodId, deletedAt: null };
    // Restoring the same payment row makes repeated checks and undo/recheck safe.
    if (statement.paymentEntry) await db.entry.update({ where: { id: statement.paymentEntry.id }, data });
    else await db.entry.create({ data });
    const paidAt = new Date();
    await db.creditStatement.update({ where: { id: statement.id }, data: { paidAt, paidAmount: amount } });
    await db.creditInstallment.updateMany({ where: { statementId: statement.id, householdId: context.householdId, deletedAt: null }, data: { paidAt } });
    await audit(db, context, "CREDIT_STATEMENT_PAID", "credit_statement", statement.id, { amount, monthId: month.id, paymentOn: occurredOn!.toISOString().slice(0, 10), creditReleased: amount, financialPeriod: monthDto(month).periodStart });
  });
}
