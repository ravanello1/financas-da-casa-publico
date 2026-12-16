"use client";

import { useState } from "react";
import { NavigationLink as Link } from "@/components/navigation-link";
import { ArrowDownIcon, ArrowUpIcon, DocumentIcon, SearchIcon, TrendIcon } from "./icons";
import type { EntryView, FinanceFormAction } from "./types";
import { InstallmentDetails } from "./installment-details";

export function EntryTimeline({ entries, canEdit, deleteAction, newEntryHref }: {
  entries: EntryView[]; canEdit: boolean; deleteAction?: FinanceFormAction; newEntryHref?: string;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "expense" | "income" | "credit" | "investment">("all");
  const visible = entries.filter((entry) => {
    const match = !query.trim() || [entry.description, entry.category, entry.paymentMethod, entry.installment?.cardLabel].filter(Boolean).join(" ").toLocaleLowerCase("pt-BR").includes(query.trim().toLocaleLowerCase("pt-BR"));
    return match && (filter === "all" || filter === "credit" && Boolean(entry.installment) || filter === "income" && entry.kind === "INCOME" || filter === "investment" && entry.kind === "INVESTMENT" || filter === "expense" && entry.kind === "EXPENSE" && !entry.installment);
  });
  if (!entries.length) return <section className="panel activity-empty" aria-label="Movimentações do mês"><DocumentIcon /><h2>Sua linha do tempo começa aqui</h2><p>Registre entradas, saídas e investimentos. Cada movimentação ficará organizada por data.</p>{canEdit && newEntryHref ? <Link className="button button--primary" href={newEntryHref}>Adicionar primeiro lançamento</Link> : null}</section>;
  return <section className="panel activity-panel" aria-label="Movimentações do mês">
    <div className="analytics-heading"><div><span className="eyebrow">Linha do tempo</span><h2>Últimos lançamentos</h2><p>{entries.length} {entries.length === 1 ? "movimentação neste mês" : "movimentações neste mês"}, da mais recente para a mais antiga.</p></div></div>
    <div className="activity-tools"><label className="activity-search"><SearchIcon /><span className="sr-only">Buscar lançamento</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar lançamento" /></label><div className="activity-filters" aria-label="Filtrar lançamentos">{([["all", "Todas"], ["expense", "Saídas"], ["income", "Entradas"], ["credit", "Crédito"], ["investment", "Investimentos"]] as const).map(([value, label]) => <button type="button" key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>)}</div></div>
    {visible.length ? <ol className="entry-timeline">{visible.map((entry) => {
      const income = entry.kind === "INCOME";
      const investment = entry.kind === "INVESTMENT";
      const type = income ? "Entrada" : investment ? "Investimento" : entry.installment ? "Compra no crédito" : entry.creditStatementId ? "Pagamento de fatura" : "Saída";
      return <li key={entry.id} className={`entry-timeline__item entry-timeline__item--${income ? "income" : investment ? "investment" : "expense"}`}>
        <span className="entry-timeline__marker">{income ? <ArrowDownIcon /> : investment ? <TrendIcon /> : <ArrowUpIcon />}</span>
        <div className="entry-timeline__content">
          <div className="entry-timeline__date"><time>{entry.occurredOn ?? (entry.installment ? "Parcela prevista" : "Sem data informada")}</time><span>{type}</span></div>
          <div className="entry-timeline__main"><h3>{entry.description}</h3><strong>{income ? "+" : entry.installment ? "" : "−"}{entry.amount}</strong></div>
          <p>{income ? entry.moneySource === "CASH" ? "Salário + outras entradas" : entry.moneySource : investment ? "Aporte em investimento" : [entry.category, entry.paymentMethod].filter(Boolean).join(" · ") || "Sem categoria"}</p>
          <InstallmentDetails entry={entry} />
          {entry.creditStatementId ? <p className="finance-form__hint">Gerencie este pagamento na aba Faturas do cartão.</p> : null}
          {canEdit && !entry.creditStatementId ? <div className="entry-timeline__actions">
            {entry.editHref ? <Link href={entry.editHref} aria-label={`Editar ${entry.description}`}>Editar</Link> : null}
            {deleteAction ? <details className="timeline-delete"><summary aria-label={`Opções para excluir ${entry.description}`}>{entry.installment ? "Excluir parcela" : "Excluir"}</summary><form action={deleteAction}><input type="hidden" name="entryId" value={entry.id} /><p>{entry.installment ? "Excluir apenas esta parcela? As outras parcelas da compra serão mantidas." : "Excluir este lançamento?"}</p><button className="button button--outline" type="submit">Confirmar exclusão</button></form></details> : null}
          </div> : null}
        </div>
      </li>;
    })}</ol> : <p className="activity-no-results">Nenhum lançamento corresponde à busca ou ao filtro.</p>}
  </section>;
}
