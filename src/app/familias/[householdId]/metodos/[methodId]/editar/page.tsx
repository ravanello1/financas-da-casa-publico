import { NavigationLink as Link } from "@/components/navigation-link";

import { notFound, redirect } from "next/navigation";

import { updatePaymentMethodAction } from "@/app/actions/finance";
import { PaymentMethodForm } from "@/components/finance/forms";
import { requireHouseholdAccess } from "@/lib/auth/authorization";
import { AuthenticationRequiredError, HouseholdAccessDeniedError } from "@/lib/auth/errors";
import { getMonthSummary, listPaymentMethods } from "@/server/finance";
import { FinanceError } from "@/server/finance/money";

export const dynamic = "force-dynamic";

export default async function EditPaymentMethodPage({
  params,
  searchParams,
}: {
  params: Promise<{ householdId: string; methodId: string }>;
  searchParams: Promise<{ mes?: string }>;
}) {
  const { householdId, methodId } = await params;
  const { mes: monthId } = await searchParams;
  if (!monthId) notFound();
  let context;
  try {
    context = await requireHouseholdAccess(householdId);
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) redirect("/entrar");
    if (error instanceof HouseholdAccessDeniedError) notFound();
    throw error;
  }

  try {
    await getMonthSummary(context, monthId);
  } catch (error) {
    if (error instanceof FinanceError && error.status === 404) notFound();
    throw error;
  }
  const methods = await listPaymentMethods(context);
  const method = methods.find((item) => item.id === methodId);
  if (!method) notFound();
  const back = `/familias/${householdId}/meses/${monthId}`;

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="edit-method-title">
        <p className="auth-eyebrow">Finanças da família</p>
        <h1 id="edit-method-title">Editar método de pagamento</h1>
        <PaymentMethodForm
          action={updatePaymentMethodAction.bind(null, householdId, monthId, methodId)}
          initial={{ id: method.id, name: method.name }}
        />
        <Link href={back} className="text-link">Voltar ao mês</Link>
      </section>
    </main>
  );
}
