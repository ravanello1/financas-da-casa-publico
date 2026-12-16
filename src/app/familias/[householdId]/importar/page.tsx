import { NavigationLink as Link } from "@/components/navigation-link";
import { OpenFinanceImport } from "@/components/finance/open-finance-import";
import { requirePageAccess } from "@/lib/auth/page-access";
import { commitOpenFinanceAction, previewOpenFinanceAction } from "./actions";

export default async function OpenFinanceImportPage({ params, searchParams }: { params: Promise<{ householdId: string }>; searchParams: Promise<{ voltar?: string }> }) {
  const { householdId } = await params;
  const { voltar } = await searchParams;
  await requirePageAccess(householdId);
  // Only a month page of this same household is accepted as the way back.
  const back = typeof voltar === "string" && new RegExp(`^/familias/${householdId}/meses/[0-9a-f-]{36}(\\?[\\w=&%-]*)?$`, "u").test(voltar) ? voltar : "/";
  return <main className="auth-page open-finance-page"><section className="auth-card open-finance-card">
    <p className="auth-eyebrow">Open Finance</p><h1>Importar do banco</h1>
    <p>Envie o arquivo exportado do Open Finance. Antes de salvar, você vê cada lançamento, o mês em que ele entra e o que será ignorado.</p>
    <OpenFinanceImport preview={previewOpenFinanceAction.bind(null, householdId)} commit={commitOpenFinanceAction.bind(null, householdId)} backHref={back} />
    <p className="auth-note">Importar o mesmo arquivo de novo não duplica lançamentos. Pagamentos de fatura continuam sendo marcados em Cartões.</p>
    <Link className="text-link" href={back}>Voltar ao painel</Link>
  </section></main>;
}
