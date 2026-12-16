import { ArrowDownIcon, ArrowUpIcon } from "./icons";
import { LegacyBalanceCards as BalanceCards } from "./legacy-balance-cards";
import type { CategoryView, SummaryView } from "./types";

export function MonthlyOverview({ summary, categories }: {
  summary: SummaryView; categories: CategoryView[];
}) {
  return (
    <section className="monthly-overview" aria-label="Visão do mês">
      <BalanceCards summary={summary} />
      <div className="monthly-overview__columns">
        <article className="panel monthly-kpi" aria-label="KPI de entradas"><div className="monthly-kpi__title"><ArrowDownIcon /><h3>Entradas</h3></div><strong>{summary.income}</strong><dl><div><dt>Salário + outras entradas</dt><dd>{summary.cashIncome}</dd></div><div><dt>VA / VR</dt><dd>{summary.benefitsIncome}</dd></div></dl></article>
        <article className="panel monthly-kpi monthly-kpi--expenses" aria-label="KPI de saídas por categoria"><div className="monthly-kpi__title"><ArrowUpIcon /><h3>Saídas<span className="monthly-kpi__detail-title"> por categoria</span></h3></div><strong>{summary.expenses}</strong><dl>{categories.map((category) => <div key={category.id}><dt>{category.name}</dt><dd>{category.actual}</dd></div>)}</dl>{categories.length === 0 ? <p>Nenhuma saída registrada neste mês.</p> : null}</article>
      </div>
    </section>
  );
}
