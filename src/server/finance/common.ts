import { Prisma, HouseholdRole, MonthStatus, type Entry, type GlobalCategory, type Month, type MonthCategory, type PaymentMethod } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { calendarPeriod } from "@/lib/finance/financial-period";
import { FinanceError, validateId } from "./money";
import type { AuthorizedHouseholdContext, EntryDto, GlobalCategoryDto, MonthCategoryDto, MonthDto, PaymentMethodDto } from "./types";

export type FinanceDb = typeof prisma | Prisma.TransactionClient;

// Card purchases are commitments; only invoice payments are cash outflows.
// Keep previously paid, unassigned installments as historical cash payments.
export const cashFlowWhere = {
  OR: [{ creditInstallmentId: null }, { creditInstallment: { statementId: null, paidAt: { not: null } } }],
} satisfies Prisma.EntryWhereInput;

export async function requireMember(db: FinanceDb, context: AuthorizedHouseholdContext, ownerOnly = false): Promise<HouseholdRole> {
  if (!context || typeof context !== "object") throw new FinanceError("FORBIDDEN", "Acesso negado.", 403);
  validateId(context.householdId);
  validateId(context.userId);
  const member = await db.householdMember.findUnique({
    where: { householdId_userId: { householdId: context.householdId, userId: context.userId } },
    select: { role: true },
  });
  if (!member || (ownerOnly && member.role !== HouseholdRole.OWNER)) {
    throw new FinanceError("FORBIDDEN", "Acesso negado a esta família.", 403);
  }
  return member.role;
}

export async function monthForHousehold(db: FinanceDb, context: AuthorizedHouseholdContext, monthId: string, mustBeOpen = false): Promise<Month> {
  validateId(monthId);
  const month = await db.month.findFirst({ where: { id: monthId, householdId: context.householdId } });
  if (!month) throw new FinanceError("NOT_FOUND", "Mês não encontrado.", 404);
  if (mustBeOpen && month.status !== MonthStatus.OPEN) {
    throw new FinanceError("MONTH_CLOSED", "Reabra o mês antes de alterar seus dados.", 409);
  }
  return month;
}

export async function audit(
  db: Prisma.TransactionClient,
  context: AuthorizedHouseholdContext,
  action: string,
  entityType: string,
  entityId: string,
  details?: Prisma.InputJsonValue,
): Promise<void> {
  await db.auditEvent.create({
    data: {
      householdId: context.householdId,
      actorUserId: context.userId,
      action,
      entityType,
      entityId,
      ...(details === undefined ? {} : { details }),
    },
  });
}

export async function writeTransaction<T>(operation: (db: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  // Callbacks contain database work only, so an aborted transaction can be retried.
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(operation, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 15_000 });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === "P2034" && attempt < 5) {
          await new Promise((resolve) => setTimeout(resolve, 30 * 2 ** attempt + Math.floor(Math.random() * 30)));
          continue;
        }
        if (error.code === "P2002") throw new FinanceError("CONFLICT", "Este registro já existe.", 409);
        if (error.code === "P2003") throw new FinanceError("INVALID_REFERENCE", "Referência inválida.", 400);
        if (error.code === "P2034") throw new FinanceError("RETRY", "A operação conflitou com outra alteração. Tente novamente.", 409);
      }
      throw error;
    }
  }
}

export function monthDto(month: Month): MonthDto {
  const calendar = calendarPeriod(month.year, month.month);
  return {
    id: month.id, year: month.year, month: month.month, status: month.status,
    closedAt: month.closedAt?.toISOString() ?? null,
    periodStart: month.periodStart?.toISOString().slice(0, 10) ?? calendar.periodStart,
    periodEnd: month.periodEnd?.toISOString().slice(0, 10) ?? calendar.periodEnd,
  };
}

export function globalCategoryDto(category: GlobalCategory): GlobalCategoryDto {
  return { id: category.id, name: category.name, defaultExpectedAmount: category.defaultExpectedAmount.toFixed(2), active: category.active };
}

export function monthCategoryDto(category: MonthCategory): MonthCategoryDto {
  return { id: category.id, monthId: category.monthId, globalCategoryId: category.globalCategoryId, name: category.name, expectedAmount: category.expectedAmount.toFixed(2), active: category.active, position: category.position };
}

export function paymentMethodDto(method: PaymentMethod): PaymentMethodDto {
  return { id: method.id, name: method.name, active: method.active };
}

export function entryDto(entry: Entry): EntryDto {
  return {
    id: entry.id,
    monthId: entry.monthId,
    monthCategoryId: entry.monthCategoryId,
    paymentMethodId: entry.paymentMethodId,
    kind: entry.kind,
    moneySource: entry.moneySource,
    description: entry.description,
    occurredOn: entry.occurredOn?.toISOString().slice(0, 10) ?? null,
    amount: entry.amount.toFixed(2),
    createdAt: entry.createdAt.toISOString(),
    ...(entry.creditStatementId ? { creditStatementId: entry.creditStatementId } : {}),
  };
}
