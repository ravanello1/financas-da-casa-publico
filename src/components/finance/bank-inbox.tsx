"use client";

import { useState, useTransition } from "react";
import { NavigationLink as Link } from "@/components/navigation-link";
import { formatPeriodDate } from "@/lib/finance/financial-period";
import type { InboxCommitResult, InboxPreview, InboxSourcePreview, OpenFinanceCardChoice } from "@/server/finance";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };
type Choices = Record<string, Record<string, OpenFinanceCardChoice>>;

const brl = (value: string) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value));
const ACTION_LABEL = { INCOME: "Entrada", EXPENSE: "Saída no débito", CARD_PURCHASE: "Compra no cartão", SKIP: "Aguardando" } as const;

export function BankInbox({ initial, preview, commit, dismiss, backHref }: {
  initial: InboxPreview;
  preview: (choices: Choices) => Promise<Result<InboxPreview>>;
  commit: (input: { source: string; cards: Record<string, OpenFinanceCardChoice> }) => Promise<Result<InboxCommitResult>>;
  dismiss: (itemIds: string[]) => Promise<Result<number>>;
  backHref: string;
}) {
  const [inbox, setInbox] = useState(initial);
  const [choices, setChoices] = useState<Choices>({});
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const reload = (next: Choices) => startTransition(async () => {
    const result = await preview(next);
    if (result.ok) setInbox(result.data);
    else setError(result.error);
  });

  function choose(source: string, externalId: string, choice: OpenFinanceCardChoice) {
    const next = { ...choices, [source]: { ...choices[source], [externalId]: choice } };
    setChoices(next);
    setError(null);
    reload(next);
  }

  function launch(source: string) {
    startTransition(async () => {
      setError(null); setDone(null);
      const result = await commit({ source, cards: choices[source] ?? {} });
      if (!result.ok) { setError(result.error); return; }
      const { createdEntries, createdPurchases, createdCards, stillPending } = result.data;
      setDone(`${createdEntries} lançamentos e ${createdPurchases} compras no cartão lançados${createdCards ? `, ${createdCards} cartão criado` : ""}.${stillPending ? ` ${stillPending} continuam aguardando.` : ""}`);
      const refreshed = await preview(choices);
      if (refreshed.ok) setInbox(refreshed.data);
    });
  }

  function discard(itemId: string) {
    startTransition(async () => {
      setError(null); setDone(null);
      const result = await dismiss([itemId]);
      if (!result.ok) { setError(result.error); return; }
      const refreshed = await preview(choices);
      if (refreshed.ok) setInbox(refreshed.data);
    });
  }

  return <div className="open-finance-import bank-inbox" aria-busy={pending}>
    {error ? <p role="alert">{error}</p> : null}
    {done ? <p className="bank-inbox-done" role="status">{done} <Link href={backHref}>Ver o mês</Link></p> : null}
    {!inbox.pending ? <p className="bank-inbox-empty">Nada esperando revisão. Novas movimentações aparecem aqui assim que o banco enviar.</p> : null}
    {inbox.pending > inbox.sources.reduce((total, source) => total + source.rows.length, 0)
      ? <p className="bank-inbox-more">Mostrando os itens mais antigos. Lance ou descarte estes para ver os demais.</p> : null}
    {inbox.sources.map((source) => <InboxSource key={source.source} source={source} choices={choices[source.source] ?? {}} pending={pending}
      onChoose={(externalId, choice) => choose(source.source, externalId, choice)} onLaunch={() => launch(source.source)} onDiscard={discard} />)}
  </div>;
}

function InboxSource({ source, choices, pending, onChoose, onLaunch, onDiscard }: {
  source: InboxSourcePreview; choices: Record<string, OpenFinanceCardChoice>; pending: boolean;
  onChoose: (externalId: string, choice: OpenFinanceCardChoice) => void; onLaunch: () => void; onDiscard: (itemId: string) => void;
}) {
  const months = new Map(source.months.map((month) => [month.id, month.label]));
  const ready = source.rows.filter((row) => row.action !== "SKIP");
  const waiting = source.rows.filter((row) => row.action === "SKIP");
  const row = (item: InboxSourcePreview["rows"][number]) => <li key={item.externalId}>
    <span><strong>{item.description}</strong><small>{formatPeriodDate(item.date)} · {item.action === "SKIP" ? item.reason : ACTION_LABEL[item.action]}{item.monthId ? ` · ${months.get(item.monthId)}` : ""}{item.installments && item.installments > 1 ? ` · ${item.installments}× (total ${brl(item.total!)})` : ""}</small></span>
    <b className={item.direction === "INFLOW" ? "is-income" : "is-expense"}>{item.direction === "INFLOW" ? "+" : "−"}{brl(item.amount)}</b>
    {source.itemIds[item.externalId] ? <button className="bank-inbox-dismiss" type="button" disabled={pending} onClick={() => onDiscard(source.itemIds[item.externalId])} aria-label={`Descartar ${item.description}`}>Descartar</button> : null}
  </li>;

  return <section className="bank-inbox-source" aria-label={source.institution}>
    <h2>{source.institution}</h2>
    {source.cards.filter((card) => card.status === "CHOOSE").map((card) => <fieldset key={card.externalId} className="open-finance-card-choice">
      <legend>{card.label} · limite {brl(card.limit)}</legend>
      <label>Usar qual cartão?
        <select value={choices[card.externalId]?.creditCardId ?? ""} disabled={pending}
          onChange={(event) => onChoose(card.externalId, event.currentTarget.value ? { creditCardId: event.currentTarget.value } : { closingDay: choices[card.externalId]?.closingDay })}>
          <option value="">Criar um cartão novo</option>
          {source.existingCards.map((existing) => <option key={existing.id} value={existing.id}>{existing.label}</option>)}
        </select>
      </label>
      {!choices[card.externalId]?.creditCardId ? <label>Dia de fechamento da fatura
        <input type="number" inputMode="numeric" min={1} max={31} defaultValue={card.closingDay ?? ""} disabled={pending}
          onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }}
          onBlur={(event) => { const day = Number(event.currentTarget.value); if (Number.isInteger(day) && day >= 1 && day <= 31 && day !== card.closingDay) onChoose(card.externalId, { closingDay: day }); }} />
      </label> : null}
    </fieldset>)}
    <dl className="open-finance-totals">
      <div><dt>Entradas</dt><dd>{brl(source.totals.income)}</dd></div>
      <div><dt>Saídas no débito</dt><dd>{brl(source.totals.expense)}</dd></div>
      <div><dt>Compras no cartão</dt><dd>{brl(source.totals.cardPurchases)}</dd></div>
    </dl>
    <h3>Prontos para lançar ({ready.length})</h3>
    {ready.length ? <ul className="open-finance-rows bank-inbox-rows">{ready.map(row)}</ul> : <p>Nenhum item pronto.</p>}
    {waiting.length ? <>
      <h3>Aguardando ({waiting.length})</h3>
      <p className="bank-inbox-hint">Crie o mês, reabra-o ou informe o fechamento do cartão para que estes possam ser lançados.</p>
      <ul className="open-finance-rows bank-inbox-rows">{waiting.map(row)}</ul>
    </> : null}
    <button className="button button--primary" type="button" onClick={onLaunch} disabled={pending || !ready.length}>{pending ? "Salvando…" : `Lançar ${ready.length} itens`}</button>
  </section>;
}
