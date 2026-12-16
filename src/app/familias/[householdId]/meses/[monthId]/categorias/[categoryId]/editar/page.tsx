import { NavigationLink as Link } from "@/components/navigation-link";

import { notFound, redirect } from "next/navigation";

import { updateMonthCategoryAction } from "@/app/actions/finance";
import { CategoryForm } from "@/components/finance/forms";
import { requireHouseholdAccess } from "@/lib/auth/authorization";
import { AuthenticationRequiredError, HouseholdAccessDeniedError } from "@/lib/auth/errors";
import { getMonthSummary } from "@/server/finance";
import { FinanceError } from "@/server/finance/money";

export const dynamic = "force-dynamic";

export default async function EditMonthCategoryPage({
  params,
}: {
  params: Promise<{ householdId: string; monthId: string; categoryId: string }>;
}) {
  const { householdId, monthId, categoryId } = await params;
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
  const category = summary.categories.find((item) => item.id === categoryId);
  if (!category) notFound();
  const back = `/familias/${householdId}/meses/${monthId}`;

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="edit-category-title">
        <p className="auth-eyebrow">Finanças da família</p>
        <h1 id="edit-category-title">Editar categoria do mês</h1>
        <p>Alterações aqui ficam somente neste mês. A categoria global continua disponível nos próximos meses.</p>
        {summary.month.status === "CLOSED" ? (
          <p>Este mês está fechado. Reabra o mês para editar a categoria.</p>
        ) : (
          <CategoryForm
            action={updateMonthCategoryAction.bind(null, householdId, monthId, categoryId)}
            monthId={monthId}
            initial={{
              id: category.id,
              scope: category.globalCategoryId ? "GLOBAL" : "MONTH",
              name: category.name,
              expectedAmount: category.expectedAmount.replace(".", ","),
            }}
          />
        )}
        <Link href={back} className="text-link">Voltar ao mês</Link>
      </section>
    </main>
  );
}
