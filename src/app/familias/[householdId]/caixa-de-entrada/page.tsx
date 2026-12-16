import { headers } from "next/headers";
import { NavigationLink as Link } from "@/components/navigation-link";
import { BankInbox } from "@/components/finance/bank-inbox";
import { InboxTokens } from "@/components/finance/inbox-tokens";
import { requirePageAccess } from "@/lib/auth/page-access";
import { listInboxTokens, previewInbox } from "@/server/finance";
import { commitInboxAction, createInboxTokenAction, dismissInboxAction, previewInboxAction, revokeInboxTokenAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function BankInboxPage({ params, searchParams }: { params: Promise<{ householdId: string }>; searchParams: Promise<{ voltar?: string }> }) {
  const { householdId } = await params;
  const { voltar } = await searchParams;
  const context = await requirePageAccess(householdId);
  // Only a month page of this same household is accepted as the way back.
  const back = typeof voltar === "string" && new RegExp(`^/familias/${householdId}/meses/[0-9a-f-]{36}(\\?[\\w=&%-]*)?$`, "u").test(voltar) ? voltar : "/";
  const owner = context.role === "OWNER";
  const [initial, tokens, requestHeaders] = await Promise.all([previewInbox(context), owner ? listInboxTokens(context) : Promise.resolve([]), headers()]);
  // The configured public address wins over the request header, which the client controls.
  const host = requestHeaders.get("host");
  const origin = process.env.AUTH_URL?.replace(/\/+$/u, "") ?? (host ? `${/^(localhost|127\.0\.0\.1)(:|$)/u.test(host) ? "http" : "https"}://${host}` : "");
  const endpoint = `${origin}/api/caixa-de-entrada`;
  return <main className="auth-page open-finance-page"><section className="auth-card open-finance-card">
    <p className="auth-eyebrow">Open Finance</p><h1>Caixa de entrada do banco</h1>
    <p>Compras e transferências enviadas automaticamente pelo banco esperam aqui. Confira o mês de cada uma e lance tudo de uma vez, ou descarte o que não quiser.</p>
    <BankInbox initial={initial} preview={previewInboxAction.bind(null, householdId)} commit={commitInboxAction.bind(null, householdId)} dismiss={dismissInboxAction.bind(null, householdId)} backHref={back} />
    {owner ? <InboxTokens tokens={tokens} endpoint={endpoint} create={createInboxTokenAction.bind(null, householdId)} revoke={revokeInboxTokenAction.bind(null, householdId)} /> : null}
    <p className="auth-note">Nada entra nos meses sem a sua confirmação. Pagamentos de fatura, estornos e aplicações automáticas não chegam à caixa de entrada.</p>
    <Link className="text-link" href={back}>Voltar ao painel</Link>
  </section></main>;
}
