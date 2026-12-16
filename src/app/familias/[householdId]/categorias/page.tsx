import { GlobalCategoryManager } from "@/components/finance/global-category-manager";
import { applyGlobalCategoryAction, createGlobalCategoryAction } from "@/app/actions/finance";
import { requirePageAccess } from "@/lib/auth/page-access";
import { listAccessibleHouseholds } from "@/lib/auth/authorization";
import { formatBrl } from "@/lib/finance/view-model";
import { listGlobalCategories, previewGlobalCategoryApplication } from "@/server/finance";

export default async function CategoriesPage({ params, searchParams }: {
  params: Promise<{ householdId: string }>;
  searchParams: Promise<{ sucesso?: string; erro?: string }>;
}) {
  const { householdId } = await params;
  const { sucesso, erro } = await searchParams;
  const context = await requirePageAccess(householdId);
  const [categories, households] = await Promise.all([
    listGlobalCategories(context), listAccessibleHouseholds(),
  ]);
  const views = await Promise.all(categories.map(async (category) => {
    const preview = category.active && context.role === "OWNER"
      ? await previewGlobalCategoryApplication(context, category.name, category.id) : null;
    return {
      id: category.id, name: category.name, active: category.active,
      defaultExpected: formatBrl(category.defaultExpectedAmount),
      applicableMonths: preview?.applicable.length,
      conflictingMonths: preview?.conflicts.length,
      editHref: `/familias/${householdId}/categorias/${category.id}/editar`,
    };
  }));
  return <GlobalCategoryManager
    householdId={householdId}
    householdName={households.find((household) => household.householdId === householdId)?.name ?? "Família"}
    categories={views}
    backHref="/"
    createAction={createGlobalCategoryAction.bind(null, householdId)}
    applyAction={context.role === "OWNER" ? applyGlobalCategoryAction.bind(null, householdId) : undefined}
    notice={sucesso ? "Catálogo atualizado. As cópias anteriores foram preservadas." : undefined}
    error={erro ? erro === "CATEGORY_CONFLICT" ? "Existe uma categoria com o mesmo nome em um mês aberto. Resolva o conflito antes de aplicar." : "Confira os campos e tente novamente. O nome deve ser único." : undefined}
  />;
}
