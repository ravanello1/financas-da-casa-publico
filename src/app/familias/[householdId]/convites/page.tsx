import { NavigationLink as Link } from "@/components/navigation-link";
import { InviteForm } from "@/components/auth/invite-form";
import { requirePageAccess } from "@/lib/auth/page-access";
import { listPendingHouseholdInvites } from "@/lib/auth/invitations";
import { createInviteAction } from "./actions";

export default async function InvitationsPage({ params }: { params: Promise<{ householdId: string }> }) {
  const { householdId } = await params;
  await requirePageAccess(householdId, ["OWNER"]);
  const invites = await listPendingHouseholdInvites(householdId);
  return <main className="auth-page"><section className="auth-card">
    <p className="auth-eyebrow">Acesso da família</p><h1>Convidar morador</h1>
    <InviteForm action={createInviteAction.bind(null, householdId)} />
    <h2>Convites pendentes</h2>
    {invites.length === 0 ? <p>Nenhum convite pendente.</p> : <ul>{invites.map((invite) => <li key={invite.id}>{invite.emailNormalized} · até {new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(invite.expiresAt)}</li>)}</ul>}
    <p className="auth-note">Criar outro convite para o mesmo e-mail invalida o anterior.</p>
    <Link className="text-link" href="/">Voltar ao painel</Link>
  </section></main>;
}
