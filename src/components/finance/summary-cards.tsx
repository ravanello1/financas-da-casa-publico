import { ArrowDownIcon, ArrowUpIcon } from "./icons";
import { BalanceCards } from "./balance-cards";
import type { SummaryView } from "./types";

interface SummaryCardsProps {
  summary: SummaryView;
}

export function SummaryCards({ summary }: SummaryCardsProps) {
  return (
    <section aria-label="Resumo financeiro do mês">
      <BalanceCards summary={summary} />
      <div className="summary-grid">
        <article className="summary-card summary-card--income">
          <span className="summary-card__icon"><ArrowDownIcon /></span>
          <p>Entradas</p>
          <strong>{summary.income}</strong>
          <span className="summary-card__note">Recebido neste mês</span>
        </article>
        <article className="summary-card summary-card--expenses">
          <span className="summary-card__icon"><ArrowUpIcon /></span>
          <p>Saídas</p>
          <strong>{summary.expenses}</strong>
          <span className="summary-card__note">Gastos registrados</span>
        </article>
      </div>
    </section>
  );
}
