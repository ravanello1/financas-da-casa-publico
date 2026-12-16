import { NavigationLink as Link } from "@/components/navigation-link";
import { notFound } from "next/navigation";
import { requirePageAccess } from "@/lib/auth/page-access";
import { listGlobalCategories } from "@/server/finance";
import { updateGlobalCategoryAction } from "@/app/actions/finance";

export default async function EditGlobalCategoryPage({ params }: {
  params: Promise<{ householdId: string; categoryId: string }>;
}) {
  const { householdId, categoryId } = await params;
  const context = await requirePageAccess(householdId);
  const category = (await listGlobalCategories(context)).find((item) => item.id === categoryId);
  if (!category) notFound();
  return <main className="auth-page"><section className="auth-card">
    <p className="auth-eyebrow">Padrão para os próximos meses</p><h1>Editar categoria global</h1>
    <p>Os meses já criados mantêm seus nomes e previsões. Para alterá-los, edite a categoria dentro do mês.</p>
    <form className="finance-form" action={updateGlobalCategoryAction.bind(null, householdId, categoryId)}>
      <div className="field"><label htmlFor="name">Nome</label><input id="name" name="name" maxLength={100} required defaultValue={category.name} /></div>
      <div className="field"><label htmlFor="expected">Previsão padrão (R$)</label><input id="expected" name="expectedAmount" inputMode="decimal" maxLength={24} required defaultValue={category.defaultExpectedAmount.replace(".", ",")} /></div>
      <label className="checkbox-field"><input type="checkbox" name="active" value="true" defaultChecked={category.active} /> Ativa para meses futuros</label>
      <button className="button button--primary" type="submit">Salvar categoria</button>
    </form>
    <Link className="text-link" href={`/familias/${householdId}/categorias`}>Voltar ao catálogo</Link>
  </section></main>;
}
