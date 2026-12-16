import { NavigationLink as Link } from "@/components/navigation-link";

import { notFound, redirect } from "next/navigation";
import { cookies } from "next/headers";

import { createEntryAction, createEntryCategoryAction } from "@/app/actions/finance";
import { EntryForm } from "@/components/finance/forms";
import { requireHouseholdAccess } from "@/lib/auth/authorization";
import { AuthenticationRequiredError, HouseholdAccessDeniedError } from "@/lib/auth/errors";
import { getMonthSummary, getCreditCardSummary, listPaymentMethods } from "@/server/finance";
import { FinanceError } from "@/server/finance/money";

export const dynamic = "force-dynamic";

export default async function NewEntryPage({
  params,
}: {
  params: Promise<{ householdId: string; monthId: string }>;
}) {
  const { householdId, monthId } = await params;
  let context;
  try {
    context = await requireHouseholdAccess(householdId);
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) redirect("/entrar");
    if (error instanceof HouseholdAccessDeniedError) notFound();
    throw error;
  }

  let summary;
  try {
    summary = await getMonthSummary(context, monthId);
  } catch (error) {
    if (error instanceof FinanceError && error.status === 404) notFound();
    throw error;
  }
  const [methods, creditCards] = await Promise.all([listPaymentMethods(context), getCreditCardSummary(context)]);
  const back = `/familias/${householdId}/meses/${monthId}`;
  const todayParts = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "America/Sao_Paulo" }).formatToParts(new Date());
  const part = (type: "year" | "month" | "day") => todayParts.find((item) => item.type === type)?.value ?? "";
  const today = `${part("year")}-${part("month")}-${part("day")}`;
  const suggestedDate = today >= summary.month.periodStart && today <= summary.month.periodEnd ? today : summary.month.periodStart;
  const newVisual = (await cookies()).get("financas_visual")?.value === "new";

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="new-entry-title">
        <p className="auth-eyebrow">Finanças da família</p>
        <h1 id="new-entry-title">Novo lançamento</h1>
        {summary.month.status === "CLOSED" ? (
          <p>Este mês está fechado. Reabra o mês para adicionar lançamentos.</p>
        ) : (
          <EntryForm
            action={createEntryAction.bind(null, householdId)}
            createCategoryAction={createEntryCategoryAction.bind(null, householdId, monthId)}
            creditCards={creditCards.cards.map((card) => ({ id: card.id, label: [card.bankName, card.name].filter(Boolean).join(" · "), available: card.available, closingDay: card.closingDay }))}
            creditSettingsHref={`${back}?visao=ajustes&secao=cartoes`}
            monthId={monthId}
            competence={{ year: summary.month.year, month: summary.month.month }}
            financialPeriod={summary.month}
            defaultOccurredOn={newVisual ? suggestedDate : undefined}
            categories={summary.categories.filter((item) => item.active).map((item) => ({ id: item.id, label: item.name }))}
            paymentMethods={methods.filter((item) => item.active).map((item) => ({ id: item.id, label: item.name }))}
          />
        )}
        <Link href={back} className="text-link">Voltar ao mês</Link>
      </section>
    </main>
  );
}
