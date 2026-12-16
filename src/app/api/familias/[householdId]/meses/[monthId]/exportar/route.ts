import { NextResponse } from "next/server";

import { requireHouseholdAccess } from "@/lib/auth/authorization";
import { AuthenticationRequiredError, HouseholdAccessDeniedError } from "@/lib/auth/errors";
import { csvLine } from "@/lib/finance/csv-export";
import { getMonthSummary, listEntries, listPaymentMethods } from "@/server/finance";
import { FinanceError } from "@/server/finance/money";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ householdId: string; monthId: string }> },
) {
  try {
    const { householdId, monthId } = await params;
    const context = await requireHouseholdAccess(householdId);
    const [summary, entries, methods] = await Promise.all([
      getMonthSummary(context, monthId),
      listEntries(context, monthId),
      listPaymentMethods(context),
    ]);
    const categoriesById = new Map(summary.categories.map((item) => [item.id, item.name]));
    const methodsById = new Map(methods.map((item) => [item.id, item.name]));
    const period = `${summary.month.year}-${String(summary.month.month).padStart(2, "0")}`;
    const rows = [
      csvLine(["registro", "competencia", "data", "tipo", "descricao", "categoria", "metodo", "valor", "previsto", "saldo_origem", "inicio_periodo", "termino_periodo"]),
      ...entries.map((entry) => csvLine([
        entry.installment ? "COMPRA_CREDITO" : "LANCAMENTO",
        period,
        entry.occurredOn ?? "",
        entry.installment ? "COMPRA_CREDITO" : entry.kind,
        entry.description,
        entry.monthCategoryId ? categoriesById.get(entry.monthCategoryId) ?? "" : "",
        entry.paymentMethodId ? methodsById.get(entry.paymentMethodId) ?? "" : "",
        entry.amount,
        "",
        entry.moneySource,
        summary.month.periodStart,
        summary.month.periodEnd,
      ])),
      ...summary.categories.map((category) => csvLine([
        "PREVISAO", period, "", "", "", category.name, "", "", category.expectedAmount, "", summary.month.periodStart, summary.month.periodEnd,
      ])),
    ];
    return new Response(`\uFEFF${rows.join("\r\n")}\r\n`, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="financas-${period}.csv"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    const status = error instanceof AuthenticationRequiredError ? 401
      : error instanceof HouseholdAccessDeniedError ? 403
        : error instanceof FinanceError ? error.status : 500;
    return NextResponse.json(
      { error: "Não foi possível exportar este mês." },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  }
}
