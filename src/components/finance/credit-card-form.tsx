"use client";

import { useActionState, useState } from "react";
import type { CreditCardFormAction, CreditCardView } from "./types";

const BANK_COLORS: Record<string, string> = { nubank: "#8A05BE", itaú: "#EC7000", itau: "#EC7000", inter: "#FF7A00", caixa: "#005CA9", santander: "#EC0000", "banco do brasil": "#0038A8", c6: "#242424" };

export function CreditCardForm({ action, initial }: { action: CreditCardFormAction; initial?: CreditCardView }) {
  const [state, formAction, pending] = useActionState(action, {});
  const [color, setColor] = useState(initial?.color ?? "#8A05BE");
  const [customColor, setCustomColor] = useState(Boolean(initial));
  return <form action={formAction} className="finance-form credit-card-form" aria-label={initial ? `Editar cartão ${initial.label}` : "Novo cartão de crédito"}>
    <div className="form-row">
      <div className="field"><label htmlFor={`card-bank-${initial?.id ?? "new"}`}>Banco</label><input id={`card-bank-${initial?.id ?? "new"}`} name="bankName" maxLength={100} required defaultValue={initial?.bankName} placeholder="Ex.: Nubank" onChange={(event) => { const bankColor = BANK_COLORS[event.target.value.trim().toLocaleLowerCase("pt-BR")]; if (bankColor && !customColor) setColor(bankColor); }} /></div>
      <div className="field"><label htmlFor={`card-name-${initial?.id ?? "new"}`}>Nome do cartão (opcional)</label><input id={`card-name-${initial?.id ?? "new"}`} name="name" maxLength={100} defaultValue={initial?.name ?? ""} placeholder="Ex.: Principal · final 1234" /></div>
    </div>
    <div className="form-row">
      <div className="field"><label htmlFor={`card-limit-${initial?.id ?? "new"}`}>Limite do cartão (R$)</label><input id={`card-limit-${initial?.id ?? "new"}`} name="limit" inputMode="decimal" maxLength={24} required defaultValue={initial?.limitInput} placeholder="0,00" /><small>Use vírgula para centavos.</small></div>
      <div className="field"><label htmlFor={`card-color-${initial?.id ?? "new"}`}>Cor da barra</label><input id={`card-color-${initial?.id ?? "new"}`} type="color" name="color" value={color} onChange={(event) => { setColor(event.target.value); setCustomColor(true); }} /><small>A cor identifica este cartão nos gráficos.</small></div>
    </div>
    <div className="field"><label htmlFor={`card-closing-${initial?.id ?? "new"}`}>Dia de fechamento da fatura</label><input id={`card-closing-${initial?.id ?? "new"}`} name="closingDay" type="number" min={1} max={31} required defaultValue={initial?.closingDay ?? undefined} placeholder="Ex.: 26" /><small>Vencimento 7 dias corridos após o fechamento. Nos meses mais curtos, o fechamento usa o último dia.</small></div>
    {initial ? <p className="finance-form__hint">Alterações de fechamento valem para novas faturas. As datas das faturas já geradas são preservadas.</p> : null}
    {state.error ? <p className="finance-form__warning" role="alert">{state.error}</p> : null}
    {state.success ? <p className="form-message" role="status">{state.success}</p> : null}
    <button className="button button--primary" type="submit" disabled={pending} aria-busy={pending}>{pending ? "Salvando…" : initial ? "Salvar cartão" : "Adicionar cartão"}</button>
  </form>;
}
