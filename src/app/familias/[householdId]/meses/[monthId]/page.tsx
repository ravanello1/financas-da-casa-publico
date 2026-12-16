import { notFound, redirect } from "next/navigation";
import { cookies } from "next/headers";

import { FinanceDashboard } from "@/components/finance/finance-dashboard";
import { LegacyFinanceDashboard } from "@/components/finance/legacy-finance-dashboard";
import type { DashboardView } from "@/components/finance/types";
import type { SettingsSection } from "@/components/finance/settings-panel";
import { toAnalyticsView } from "@/lib/finance/analytics";
import {
  createCategoryAction,
  createPaymentMethodAction,
  deleteEntryAction,
  setMonthStatusAction,
  updateMonthPeriodAction,
  setCreditStatementPaidAction,
  saveCreditCardAction,
} from "@/app/actions/finance";
import {
  requireHouseholdAccess,
} from "@/lib/auth/authorization";
import {
  AuthenticationRequiredError,
  HouseholdAccessDeniedError,
} from "@/lib/auth/errors";
import { getGoogleIdentity } from "@/lib/auth/identity";
import {
  toCategoryViews,
  toEntryViews,
  toMethodViews,
  toMonthOptions,
  toSummaryView,
  toCreditCardSummaryView,
  toCreditStatementViews,
} from "@/lib/finance/view-model";
import {
  getMonthSummary,
  getFinanceHistory,
  listEntries,
  listMonths,
  listPaymentMethods,
  getCreditCardSummary,
  listCreditStatements,
  countPendingInbox,
} from "@/server/finance";
import { FinanceError } from "@/server/finance/money";

export const dynamic = "force-dynamic";

const NOTICES: Record<string, string> = {
  lancamento: "Lançamento salvo.",
  excluido: "Lançamento excluído.",
  categoria: "Categoria salva.",
  metodo: "Método de pagamento salvo.",
  mes: "Status do mês atualizado.",
  periodo: "Período financeiro atualizado.",
  parcela: "Pagamento da parcela atualizado.",
};

export default async function MonthDashboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ householdId: string; monthId: string }>;
  searchParams: Promise<{ sucesso?: string; erro?: string; visao?: string; secao?: string }>;
}) {
  const { householdId, monthId } = await params;
  const { sucesso, erro, visao, secao } = await searchParams;
  const visual = (await cookies()).get("financas_visual")?.value === "new" ? "new" : "classic";
  const requestedView: DashboardView = visao === "resumo" ? "summary" : visao === "atividade" ? "activity" : visao === "cartoes" ? "cards" : visao === "ajustes" ? "settings" : "monthly";
  const view: DashboardView = visual === "classic" && requestedView === "cards" ? "summary" : requestedView;
  const settingsSection: SettingsSection | undefined = secao === "cartoes" || secao === "periodo" || secao === "categorias" || secao === "metodos" || secao === "casa" ? secao : undefined;

  let context;
  try {
    context = await requireHouseholdAccess(householdId);
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) redirect("/entrar");
    if (error instanceof HouseholdAccessDeniedError) notFound();
    throw error;
  }

  let data;
  try {
    data = await Promise.all([
      getMonthSummary(context, monthId),
      listMonths(context),
      view === "activity" ? listEntries(context, monthId) : Promise.resolve([]),
      view === "activity" || view === "settings" ? listPaymentMethods(context) : Promise.resolve([]),
      view === "summary" ? getFinanceHistory(context, monthId) : Promise.resolve([]),
      getGoogleIdentity(),
      view === "summary" || view === "cards" || view === "settings" ? getCreditCardSummary(context, monthId) : Promise.resolve(undefined),
      view === "summary" || view === "cards" || view === "settings" ? listCreditStatements(context) : Promise.resolve([]),
      countPendingInbox(context),
    ]);
  } catch (error) {
    if (error instanceof FinanceError && error.status === 404) notFound();
    throw error;
  }

  const [summary, months, entries, methods, history, identity, creditCards, statements, inboxCount] = data;
  const back = encodeURIComponent(`/familias/${householdId}/meses/${monthId}`);
  const notice = sucesso && NOTICES[sucesso]
    ? NOTICES[sucesso]
    : erro === "INVALID_PERIOD" ? "Confira o período: o término deve ser igual ou posterior ao início."
    : erro === "MONTH_CLOSED" ? "Reabra o mês antes de alterar o período ou os lançamentos."
    : erro ? "Não foi possível concluir a operação. Revise os dados e tente novamente." : undefined;
  const Dashboard = visual === "new" ? FinanceDashboard : LegacyFinanceDashboard;

  return (
    <Dashboard
      householdName={context.householdName}
      userName={identity?.email.split("@")[0]}
      months={toMonthOptions(months, householdId)}
      currentMonthId={monthId}
      monthHref={`/familias/${householdId}/meses/${monthId}`}
      view={view}
      settingsSection={settingsSection}
      summary={toSummaryView(summary)}
      analytics={view === "summary" ? toAnalyticsView(summary, history) : undefined}
      entries={toEntryViews(entries, summary, methods, householdId)}
      creditEntries={toEntryViews(summary.creditEntries ?? [], summary, methods, householdId)}
      creditCards={creditCards ? toCreditCardSummaryView(creditCards) : undefined}
      statements={toCreditStatementViews(statements)}
      categories={toCategoryViews(summary, householdId)}
      methods={toMethodViews(methods, summary, householdId)}
      newMonthHref={`/familias/${householdId}/meses/novo`}
      newEntryHref={`/familias/${householdId}/meses/${monthId}/lancamentos/novo`}
      invitationsHref={context.role === "OWNER" ? `/familias/${householdId}/convites` : undefined}
      exportHref={`/api/familias/${householdId}/meses/${monthId}/exportar`}
      importHref={`/familias/${householdId}/importar?voltar=${back}`}
      inbox={{ href: `/familias/${householdId}/caixa-de-entrada?voltar=${back}`, count: inboxCount }}
      globalCategoriesHref={`/familias/${householdId}/categorias`}
      notice={notice}
      actions={{
        updateMonthPeriod: updateMonthPeriodAction.bind(null, householdId),
        createCategory: createCategoryAction.bind(null, householdId),
        createPaymentMethod: createPaymentMethodAction.bind(null, householdId, monthId),
        deleteEntry: deleteEntryAction.bind(null, householdId, monthId),
        setCreditStatementPaid: setCreditStatementPaidAction.bind(null, householdId, monthId),
        createCreditCard: saveCreditCardAction.bind(null, householdId, monthId, null),
        updateCreditCards: Object.fromEntries((creditCards?.cards ?? []).map((card) => [card.id, saveCreditCardAction.bind(null, householdId, monthId, card.id)])),
        closeMonth: context.role === "OWNER" ? setMonthStatusAction.bind(null, householdId, "CLOSED") : undefined,
        reopenMonth: context.role === "OWNER" ? setMonthStatusAction.bind(null, householdId, "OPEN") : undefined,
      }}
    />
  );
}
