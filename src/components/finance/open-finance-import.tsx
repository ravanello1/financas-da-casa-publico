"use client";

import { useState, useTransition } from "react";
import { NavigationLink as Link } from "@/components/navigation-link";
import { formatPeriodDate } from "@/lib/finance/financial-period";
import type { OpenFinanceCardChoice, OpenFinanceCommitResult, OpenFinancePreview } from "@/server/finance";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };
type Choices = Record<string, OpenFinanceCardChoice>;

// Same limit as the server; kept here so the client bundle does not load the schema.
const OPEN_FINANCE_MAX_BYTES = 100_000;
const brl = (value: string) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value));
const ACTION_LABEL = { INCOME: "Entrada", EXPENSE: "Saída no débito", CARD_PURCHASE: "Compra no cartão", SKIP: "Ignorado" } as const;

export function OpenFinanceImport({ preview, commit, backHref }: {
  preview: (input: { text: string; cards: Choices }) => Promise<Result<OpenFinancePreview>>;
  commit: (input: { text: string; cards: Choices; fileHash: string }) => Promise<Result<OpenFinanceCommitResult>>;
  backHref: string;
}) {
  const [text, setText] = useState<string | null>(null);
  const [choices, setChoices] = useState<Choices>({});
  const [plan, setPlan] = useState<OpenFinancePreview | null>(null);
  const [done, setDone] = useState<OpenFinanceCommitResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const refresh = (nextText: string, nextChoices: Choices) => startTransition(async () => {
    setError(null);
    const result = await preview({ text: nextText, cards: nextChoices });
    if (result.ok) setPlan(result.data);
    else { setPlan(null); setError(result.error); }
  });

  async function onFile(file: File | undefined) {
    setDone(null); setPlan(null); setChoices({});
    if (!file) return;
    if (file.size > OPEN_FINANCE_MAX_BYTES) { setError("Arquivo maior que 100 KB. Exporte um período menor."); return; }
    const content = await file.text();
    setText(content);
    refresh(content, {});
  }

  function choose(externalId: string, choice: OpenFinanceCardChoice) {
    if (!text) return;
    const next = { ...choices, [externalId]: choice };
    setChoices(next);
    refresh(text, next);
  }

  function confirm() {
    if (!text || !plan) return;
    startTransition(async () => {
      setError(null);
      const result = await commit({ text, cards: choices, fileHash: plan.fileHash });
      if (result.ok) { setDone(result.data); setPlan(null); setText(null); }
      else setError(result.error);
    });
  }

  if (done) return <div className="open-finance-done" role="status">
    <h2>Importação concluída</h2>
    <p>{done.createdEntries} lançamentos e {done.createdPurchases} compras no cartão importados{done.createdCards ? `, ${done.createdCards} cartão criado` : ""}{done.updatedCards ? `, ${done.updatedCards} cartão atualizado` : ""}. {done.skipped} itens ignorados.</p>
    <Link className="button button--primary" href={backHref}>Ver o mês</Link>
  </div>;

  const months = new Map(plan?.months.map((month) => [month.id, month.label]));
  const importable = plan?.rows.filter((row) => row.action !== "SKIP") ?? [];
  const skipped = plan?.rows.filter((row) => row.action === "SKIP") ?? [];

  return <div className="open-finance-import" aria-busy={pending}>
    <label className="open-finance-file">
      <span>Arquivo do Open Finance (.json)</span>
      <input type="file" accept="application/json,.json" onChange={(event) => onFile(event.currentTarget.files?.[0])} disabled={pending} />
    </label>
    {error ? <p role="alert">{error}</p> : null}
    {pending && !plan ? <p role="status">Lendo o arquivo…</p> : null}
    {plan ? <>
      <h2>{plan.institution}</h2>
      {plan.cards.map((card) => <fieldset key={card.externalId} className="open-finance-card-choice">
        <legend>{card.label} · limite {brl(card.limit)}</legend>
        {card.status === "LINKED" ? <p>Vinculado ao cartão já importado. O limite será atualizado.</p> : <>
          <label>Usar qual cartão?
            <select value={choices[card.externalId]?.creditCardId ?? ""} disabled={pending}
              onChange={(event) => choose(card.externalId, event.currentTarget.value ? { creditCardId: event.currentTarget.value } : { closingDay: choices[card.externalId]?.closingDay })}>
              <option value="">Criar um cartão novo</option>
              {plan.existingCards.map((existing) => <option key={existing.id} value={existing.id}>{existing.label}</option>)}
            </select>
          </label>
          {!choices[card.externalId]?.creditCardId ? <label>Dia de fechamento da fatura
            <input type="number" inputMode="numeric" min={1} max={31} defaultValue={card.closingDay ?? ""} disabled={pending}
              onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }}
              onBlur={(event) => { const day = Number(event.currentTarget.value); if (Number.isInteger(day) && day >= 1 && day <= 31 && day !== card.closingDay) choose(card.externalId, { closingDay: day }); }} />
          </label> : null}
        </>}
      </fieldset>)}
      <dl className="open-finance-totals">
        <div><dt>Entradas</dt><dd>{brl(plan.totals.income)}</dd></div>
        <div><dt>Saídas no débito</dt><dd>{brl(plan.totals.expense)}</dd></div>
        <div><dt>Compras no cartão</dt><dd>{brl(plan.totals.cardPurchases)}</dd></div>
      </dl>
      <h3>Serão importados ({importable.length})</h3>
      {importable.length ? <ul className="open-finance-rows">{importable.map((row) => <li key={row.externalId}>
        <span><strong>{row.description}</strong><small>{formatPeriodDate(row.date)} · {ACTION_LABEL[row.action]}{row.monthId ? ` · ${months.get(row.monthId)}` : ""}{row.installments && row.installments > 1 ? ` · ${row.installments}× (total ${brl(row.total!)})` : ""}</small></span>
        <b className={row.direction === "INFLOW" ? "is-income" : "is-expense"}>{row.direction === "INFLOW" ? "+" : "−"}{brl(row.amount)}</b>
      </li>)}</ul> : <p>Nada novo para importar.</p>}
      {skipped.length ? <details className="open-finance-skipped"><summary>Ignorados ({skipped.length})</summary><ul className="open-finance-rows">{skipped.map((row) => <li key={row.externalId}>
        <span><strong>{row.description}</strong><small>{formatPeriodDate(row.date)} · {row.reason}</small></span><b>{brl(row.amount)}</b>
      </li>)}</ul></details> : null}
      <button className="button button--primary" type="button" onClick={confirm} disabled={pending || !importable.length}>{pending ? "Importando…" : `Importar ${importable.length} itens`}</button>
    </> : null}
  </div>;
}
