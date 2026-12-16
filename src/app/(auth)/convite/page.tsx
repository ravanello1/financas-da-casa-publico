import { SignOutButton } from "@/components/sign-out-button";
import { redirect } from "next/navigation";

import { getGoogleIdentity } from "@/lib/auth/identity";
import { acceptInviteAction } from "./actions";

export default async function InvitePage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>;
}) {
  const identity = await getGoogleIdentity();
  if (!identity) redirect("/entrar");

  const { erro } = await searchParams;

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="invite-title">
        <p className="auth-eyebrow">Finanças da família</p>
        <h1 id="invite-title">Aceitar convite</h1>
        <p>
          Você entrou com <strong>{identity.email}</strong>. Insira o código recebido
          para vincular essa conta à família.
        </p>
        {erro === "invalido" ? (
          <p role="alert">
            O convite é inválido, expirou ou pertence a outro endereço de e-mail.
          </p>
        ) : null}
        <form action={acceptInviteAction}>
          <label htmlFor="invite-token">Código do convite</label>
          <input
            id="invite-token"
            name="token"
            type="password"
            minLength={32}
            maxLength={256}
            autoComplete="off"
            spellCheck={false}
            required
          />
          <button type="submit">Aceitar convite</button>
        </form>
        <SignOutButton />
      </section>
    </main>
  );
}
