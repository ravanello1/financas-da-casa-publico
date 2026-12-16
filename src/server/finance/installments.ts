import { Prisma, type Month, type CreditPurchase } from "@prisma/client";
import { installmentCompetence, installmentTotal, MAX_INSTALLMENTS } from "@/lib/finance/installments";
import { audit, entryDto } from "./common";
import { FinanceError, centsToMoney, moneyToCents } from "./money";
import type { AuthorizedHouseholdContext, InstallmentDto } from "./types";
import { attachStatements } from "./statements";

export const installmentInclude = {
  creditInstallment: {
    include: { statement: { select: { id: true, closingOn: true, dueOn: true } }, purchase: { include: { creditCard: { select: { id: true, bankName: true, name: true } }, installments: { select: { number: true, paidAt: true, deletedAt: true } } } } },
  },
} satisfies Prisma.EntryInclude;

type InstallmentEntry = Prisma.EntryGetPayload<{ include: typeof installmentInclude }>;

export function installmentEntryDto(entry: InstallmentEntry) {
  const dto = entryDto(entry);
  const installment = entry.creditInstallment;
  if (!installment) return dto;
  const purchase = installment.purchase;
  const amount = moneyToCents(purchase.installmentAmount.toFixed(2));
  const total = amount * BigInt(purchase.installmentCount);
  const paidCount = purchase.installments.filter((item) => item.number <= installment.number && item.paidAt && !item.deletedAt).length;
  const paid = amount * BigInt(paidCount);
  const cancelledCount = purchase.installments.filter((item) => item.deletedAt).length;
  const tracking: InstallmentDto = {
    purchaseId: purchase.id, number: installment.number, count: purchase.installmentCount,
    total: centsToMoney(total), paidAmount: centsToMoney(paid),
    remainingAmount: centsToMoney(total - paid - amount * BigInt(cancelledCount)), paid: Boolean(installment.paidAt),
    creditCardId: purchase.creditCardId, cardLabel: [purchase.creditCard.bankName, purchase.creditCard.name].filter(Boolean).join(" · "),
    ...(installment.statement ? { statementId: installment.statement.id, closingOn: installment.statement.closingOn.toISOString().slice(0, 10), dueOn: installment.statement.dueOn.toISOString().slice(0, 10) } : {}),
  };
  return { ...dto, installment: tracking };
}

/** Attach obligations to existing budgets; this function never creates a month. */
export async function materializeInstallments(db: Prisma.TransactionClient, context: AuthorizedHouseholdContext, input: Month | Month[]) {
  const months = (Array.isArray(input) ? input : [input]).filter((month) => month.status === "OPEN");
  if (!months.length) return;
  const monthsByCompetence = new Map(months.map((month) => [`${month.year}:${month.month}`, month]));
  const monthIds = months.map((month) => month.id);
  const installments = await db.creditInstallment.findMany({
    where: { householdId: context.householdId, OR: months.map(({ year, month }) => ({ year, month })), deletedAt: null, entry: { is: null } },
    include: { purchase: true },
  });
  if (!installments.length) return;
  const categories = await db.monthCategory.findMany({ where: { monthId: { in: monthIds }, householdId: context.householdId } });
  const categoryIds = new Map(categories.map((item) => [`${item.monthId}:${item.normalizedName}`, item.id]));
  const missingCategories = new Map<string, Prisma.MonthCategoryCreateManyInput>();
  for (const item of installments) {
    const month = monthsByCompetence.get(`${item.year}:${item.month}`)!;
    const key = `${month.id}:${item.purchase.categoryNormalizedName}`;
    if (categoryIds.has(key) || missingCategories.has(key)) continue;
    missingCategories.set(key, {
      householdId: context.householdId, monthId: month.id, name: item.purchase.categoryName,
      normalizedName: item.purchase.categoryNormalizedName, position: 4 + missingCategories.size,
    });
  }
  if (missingCategories.size) {
    await db.monthCategory.createMany({ data: [...missingCategories.values()], skipDuplicates: true });
    for (const category of await db.monthCategory.findMany({ where: { monthId: { in: monthIds }, householdId: context.householdId }, select: { id: true, monthId: true, normalizedName: true } })) {
      categoryIds.set(`${category.monthId}:${category.normalizedName}`, category.id);
    }
  }
  await db.entry.createMany({
    data: installments.map((item) => {
      const month = monthsByCompetence.get(`${item.year}:${item.month}`)!;
      return {
      householdId: context.householdId, monthId: month.id, kind: "EXPENSE", moneySource: "CASH",
      description: item.purchase.description, amount: item.purchase.installmentAmount,
      occurredOn: item.number === 1 ? item.purchase.purchasedOn : null,
      monthCategoryId: categoryIds.get(`${month.id}:${item.purchase.categoryNormalizedName}`)!,
      paymentMethodId: item.purchase.paymentMethodId, creditInstallmentId: item.id,
    }; }), skipDuplicates: true,
  });
  await audit(db, context, "INSTALLMENTS_ATTACHED", "month", months[0].id, { count: installments.length, monthIds });
}

export async function createCreditPurchase(
  db: Prisma.TransactionClient, context: AuthorizedHouseholdContext, month: Month,
  input: Pick<CreditPurchase, "description" | "purchasedOn" | "categoryName" | "categoryNormalizedName" | "paymentMethodId" | "creditCardId"> & { amount: string; count: number; firstEntryId?: string },
) {
  if (!Number.isInteger(input.count) || input.count < 1 || input.count > MAX_INSTALLMENTS || !installmentTotal(input.amount, input.count)) {
    throw new FinanceError("INVALID_INSTALLMENTS", `Informe de 1 a ${MAX_INSTALLMENTS} parcelas e um total válido.`);
  }
  const last = installmentCompetence(month.year, month.month, input.count);
  if (last.year > 2100) throw new FinanceError("INVALID_INSTALLMENTS", "O parcelamento precisa terminar até dezembro de 2100.");
  const purchase = await db.creditPurchase.create({ data: {
    householdId: context.householdId, paymentMethodId: input.paymentMethodId,
    creditCardId: input.creditCardId,
    description: input.description, purchasedOn: input.purchasedOn,
    categoryName: input.categoryName, categoryNormalizedName: input.categoryNormalizedName,
    installmentAmount: input.amount, installmentCount: input.count,
  } });
  await db.creditInstallment.createMany({ data: Array.from({ length: input.count }, (_, index) => ({
    householdId: context.householdId, purchaseId: purchase.id, number: index + 1,
    ...installmentCompetence(month.year, month.month, index + 1),
    paidAt: null,
  })) });
  const card = await db.creditCard.findFirstOrThrow({ where: { id: input.creditCardId, householdId: context.householdId, active: true } });
  const schedule = await db.creditInstallment.findMany({ where: { purchaseId: purchase.id, householdId: context.householdId }, include: { purchase: true } });
  await attachStatements(db, context, card, schedule);
  if (input.firstEntryId) {
    const first = await db.creditInstallment.findUniqueOrThrow({ where: { purchaseId_number: { purchaseId: purchase.id, number: 1 } } });
    await db.entry.update({ where: { id: input.firstEntryId, householdId: context.householdId }, data: { creditInstallmentId: first.id } });
  }
  const budgets = await db.month.findMany({ where: {
    householdId: context.householdId, status: "OPEN",
    OR: Array.from({ length: input.count }, (_, index) => installmentCompetence(month.year, month.month, index + 1)),
  } });
  await materializeInstallments(db, context, budgets);
  await audit(db, context, "CREDIT_PURCHASE_CREATED", "credit_purchase", purchase.id, {
    installmentAmount: input.amount, installmentCount: input.count, total: installmentTotal(input.amount, input.count)!, firstMonthId: month.id,
  });
  const entry = await db.entry.findFirstOrThrow({ where: { householdId: context.householdId, monthId: month.id, creditInstallment: { purchaseId: purchase.id, number: 1 } }, include: installmentInclude });
  return installmentEntryDto(entry);
}
