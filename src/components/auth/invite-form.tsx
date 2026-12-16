"use client";
import { useActionState } from "react";
import type { InviteState } from "@/app/familias/[householdId]/convites/actions";

export function InviteForm({ action }: {
  action: (previous: InviteState, data: FormData) => Promise<InviteState>;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return <>
    <form action={formAction} className="finance-form">
      <div className="field"><label htmlFor="invite-email">E-mail da conta Google</label>
        <input id="invite-email" name="email" type="email" maxLength={320} autoComplete="off" required />
      </div>
      <p>A pessoa poderá organizar os lançamentos e categorias desta família. O convite vence em 24 horas.</p>
      <button className="button button--primary" disabled={pending} type="submit">{pending ? "Criando…" : "Criar convite"}</button>
    </form>
    {state.error ? <p role="alert">{state.error}</p> : null}
    {state.token ? <section className="invite-result" aria-live="polite">
      <h2>Convite criado</h2>
      <p>Compartilhe este código com <strong>{state.email}</strong> por um canal privado. Ele será exibido somente agora.</p>
      <label htmlFor="created-token">Código do convite</label>
      <textarea id="created-token" readOnly value={state.token} rows={3} onFocus={(event) => event.currentTarget.select()} />
      <p>A pessoa deve abrir este site, entrar com o Google e inserir o código na página de convite.</p>
    </section> : null}
  </>;
}
