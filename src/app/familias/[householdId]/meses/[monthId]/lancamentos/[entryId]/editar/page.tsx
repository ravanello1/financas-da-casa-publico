import { NavigationLink as Link } from "@/components/navigation-link";

import { notFound, redirect } from "next/navigation";

import { updateEntryAction, createEntryCategoryAction } from "@/app/actions/finance";
import { EntryForm } from "@/components/finance/forms";
import { requireHouseholdAccess } from "@/lib/auth/authorization";
import { AuthenticationRequiredError, HouseholdAccessDeniedError } from "@/lib/auth/errors";
import { getMonthSummary, getCreditCardSummary, listEntries, listPaymentMethods } from "@/server/finance";
import { FinanceError } from "@/server/finance/money";

export const dynamic = "force-dynamic";

export default async function EditEntryPage({
  params,
}: {
  params: Promise<{ householdId: string; monthId: string; entryId: string }>;
}) {
  const { householdId, monthId, entryId } = await params;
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
  const [entries, methods, creditCards] = await Promise.all([
    listEntries(context, monthId),
    listPaymentMethods(context),
    getCreditCardSummary(context),
  ]);
  const entry = entries.find((item) => item.id === entryId);
  if (!entry) notFound();
  const back = `/familias/${householdId}/meses/${monthId}`;
  if (entry.creditStatementId) redirect(`${back}?visao=resumo#cartoes`);

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="edit-entry-title">
        <p className="auth-eyebrow">Finanças da família</p>
        <h1 id="edit-entry-title">Editar lançamento</h1>
        {summary.month.status === "CLOSED" ? (
          <p>Este mês está fechado. Reabra o mês para editar lançamentos.</p>
        ) : (
          <EntryForm
            action={updateEntryAction.bind(null, householdId, monthId, entryId)}
            createCategoryAction={createEntryCategoryAction.bind(null, householdId, monthId)}
            creditCards={creditCards.cards.map((card) => ({ id: card.id, label: [card.bankName, card.name].filter(Boolean).join(" · "), available: card.available, closingDay: card.closingDay }))}
            creditSettingsHref={`${back}?visao=ajustes#cartoes`}
            monthId={monthId}
            competence={{ year: summary.month.year, month: summary.month.month }}
            financialPeriod={summary.month}
            categories={summary.categories.filter((item) => item.active || item.id === entry.monthCategoryId).map((item) => ({ id: item.id, label: item.name }))}
            paymentMethods={methods.filter((item) => item.active || item.id === entry.paymentMethodId).map((item) => ({ id: item.id, label: item.name }))}
            initial={{
              id: entry.id,
              kind: entry.kind,
              moneySource: entry.moneySource,
              description: entry.description,
              occurredOn: entry.occurredOn ?? "",
              amount: entry.amount.replace(".", ","),
              monthCategoryId: entry.monthCategoryId,
              paymentMethodId: entry.paymentMethodId,
              installment: entry.installment,
            }}
          />
        )}
        <Link href={back} className="text-link">Voltar ao mês</Link>
      </section>
    </main>
  );
}
