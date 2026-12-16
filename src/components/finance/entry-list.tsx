import { NavigationLink as Link } from "@/components/navigation-link";

import { ArrowDownIcon, ArrowUpIcon, ArrowRightIcon } from "./icons";
import type { EntryKind, EntryView, FinanceFormAction } from "./types";

interface EntryListProps {
  entries: EntryView[];
  kind: EntryKind;
  title: string;
  description: string;
  deleteAction?: FinanceFormAction;
  canEdit?: boolean;
}

export function EntryList({ entries, kind, title, description, deleteAction, canEdit }: EntryListProps) {
  const visibleEntries = entries.filter((entry) => entry.kind === kind);
  const isIncome = kind === "INCOME";

  return (
    <section className="panel entries-panel" aria-label={title}>
      <div className="panel__heading">
        <div>
          <span className="eyebrow">Lançamentos</span>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
        <span className="count-badge">{visibleEntries.length}</span>
      </div>
      {visibleEntries.length === 0 ? (
        <div className="empty-state">
          <span className="empty-state__icon">{isIncome ? <ArrowDownIcon /> : <ArrowUpIcon />}</span>
          <strong>Nenhum lançamento ainda</strong>
          <p>{isIncome ? "As entradas deste mês aparecerão aqui." : "As saídas deste mês aparecerão aqui."}</p>
        </div>
      ) : (
        <div className="entry-table-wrap">
          <table className="entry-table">
            <thead>
              <tr><th scope="col">Descrição</th><th scope="col">{isIncome || kind === "INVESTMENT" ? "Data" : "Categoria / método"}</th><th scope="col">Valor</th><th scope="col"><span className="sr-only">Ação</span></th></tr>
            </thead>
            <tbody>
              {visibleEntries.map((entry) => (
                <tr key={entry.id}>
                  <td>
                    <span className={`entry-mark ${isIncome ? "entry-mark--income" : "entry-mark--expense"}`}>
                      {isIncome ? <ArrowDownIcon /> : <ArrowUpIcon />}
                    </span>
                    <span className="entry-table__description">{entry.description}</span>
                    <span className="entry-table__mobile-meta">{isIncome ? `${entry.occurredOn ?? "Sem data"} · ${entry.moneySource === "CASH" ? "Salário + entradas" : entry.moneySource}` : kind === "INVESTMENT" ? (entry.occurredOn ?? "Sem data") : ([entry.category, entry.paymentMethod].filter(Boolean).join(" · ") || "Sem categoria")}</span>
                  </td>
                  <td className="entry-table__meta">{isIncome ? <><span>{entry.occurredOn ?? "Sem data"}</span><small>{entry.moneySource === "CASH" ? "Salário + entradas" : entry.moneySource}</small></> : kind === "INVESTMENT" ? (entry.occurredOn ?? "Sem data") : (
                    <><span>{entry.category ?? "Sem categoria"}</span><small>{entry.paymentMethod ?? "Sem método"}</small></>
                  )}</td>
                  <td className={`entry-table__amount ${isIncome ? "text-positive" : "text-negative"}`}>
                    {isIncome ? "+" : "−"}{entry.amount}
                  </td>
                  <td className="entry-table__action">
                    {canEdit && entry.editHref ? <Link href={entry.editHref} aria-label={`Editar ${entry.description}`}><ArrowRightIcon /></Link> : null}
                    {canEdit && deleteAction ? (
                      <details className="entry-delete">
                        <summary aria-label={`Opções para excluir ${entry.description}`}>Excluir</summary>
                        <form action={deleteAction}>
                          <input type="hidden" name="entryId" value={entry.id} />
                          <p>Excluir este lançamento?</p>
                          <button type="submit">Confirmar exclusão</button>
                        </form>
                      </details>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
