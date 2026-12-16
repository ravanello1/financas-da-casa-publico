import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { cashFlowWhere, monthForHousehold, requireMember } from "./common";
import { centsToMoney } from "./money";
import type { AuthorizedHouseholdContext, FinanceHistoryDto } from "./types";

export async function getFinanceHistory(context: AuthorizedHouseholdContext, monthId: string): Promise<FinanceHistoryDto[]> {
  return prisma.$transaction(async (db) => {
    await requireMember(db, context);
    const current = await monthForHousehold(db, context, monthId);
    const months = await db.month.findMany({
      where: {
        householdId: context.householdId,
        OR: [{ year: { lt: current.year } }, { year: current.year, month: { lte: current.month } }],
      },
      select: { id: true, year: true, month: true },
      orderBy: [{ year: "asc" }, { month: "asc" }],
    });
    const grouped = await db.entry.groupBy({
      by: ["monthId", "kind"],
      where: { householdId: context.householdId, monthId: { in: months.map((month) => month.id) }, deletedAt: null, ...cashFlowWhere },
      _sum: { amount: true },
    });
    const totals = new Map(grouped.map((group) => [
      `${group.monthId}:${group.kind}`,
      centsToMoney(BigInt(group._sum.amount?.mul(100).toFixed(0) ?? "0")),
    ]));
    return months.map((month) => ({
      ...month,
      income: totals.get(`${month.id}:INCOME`) ?? "0.00",
      expense: totals.get(`${month.id}:EXPENSE`) ?? "0.00",
      investment: totals.get(`${month.id}:INVESTMENT`) ?? "0.00",
    }));
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}
