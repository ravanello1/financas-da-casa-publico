import { BalanceCards } from "./balance-cards";
import { EvolutionPanel } from "./evolution-panel";
import { ArrowDownIcon, ArrowUpIcon, TrendIcon } from "./icons";
import type { AnalyticsView, ComparisonView, CreditCardSummaryView, CreditStatementView, MonthOption, StatementPaymentAction, SummaryView } from "./types";
import { CreditCardOverview } from "./credit-card-overview";

const percentage = (value: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(value) + "%";

function Comparison({ value, spending = false }: { value: ComparisonView; spending?: boolean }) {
  if (value.direction === "unavailable") return <p className="comparison comparison--neutral">Cadastre o mês anterior para comparar.</p>;
  if (value.direction === "equal") return <p className="comparison comparison--neutral">Mesmo valor de {value.previousLabel}.</p>;
  const down = value.direction === "down";
  const favorable = spending ? down : !down;
  return <p className={`comparison comparison--${favorable ? "positive" : "negative"}`}>
    {down ? <ArrowDownIcon /> : <ArrowUpIcon />}
    <span><strong>{value.percent ?? value.difference} {down ? "a menos" : "a mais"}</strong> em relação a {value.previousLabel}.</span>
  </p>;
}

export function SummaryOverview({ summary, analytics, creditCards, settingsHref, monthLabel, statements = [], month, paymentAction }: { summary: SummaryView; analytics: AnalyticsView; creditCards?: CreditCardSummaryView; settingsHref?: string; monthLabel?: string; statements?: CreditStatementView[]; month?: MonthOption; paymentAction?: StatementPaymentAction }) {
  const usage = analytics.usagePercent;
  const ring = Math.min(100, Math.max(0, usage ?? 0));
  const circumference = 2 * Math.PI * 78;
  const largest = analytics.categories[0];
  return <section className="analytics-dashboard" aria-label="Resumo das finanças">
    <BalanceCards summary={summary} />
    {creditCards ? <CreditCardOverview summary={creditCards} settingsHref={settingsHref} monthLabel={monthLabel} statements={statements} month={month} paymentAction={paymentAction} /> : null}
    <div className="analytics-metrics">
      <article className="analytics-metric" aria-label="Entradas do mês"><span><ArrowDownIcon /> Entradas</span><strong>{summary.income}</strong></article>
      <article className="analytics-metric" aria-label="Comparação dos gastos"><span><ArrowUpIcon /> Saídas</span><strong>{summary.expenses}</strong><Comparison value={analytics.expenseChange} spending /></article>
      <article className="analytics-metric analytics-metric--accent" aria-label="Total investido"><span><TrendIcon /> Investido no mês</span><strong>{summary.investment}</strong></article>
    </div>
    <div className="analytics-grid">
      <EvolutionPanel points={analytics.history} />
      <article className="analytics-panel category-panel" aria-label="Distribuição dos gastos por categoria">
        <div className="analytics-heading"><div><h2>Onde você gastou</h2><p>{largest ? <><strong>{largest.name}</strong> representa a maior parte das saídas pagas neste mês.</> : "A distribuição aparece quando você registrar saídas."}</p></div></div>
        {largest ? <ul className="category-share-list">{analytics.categories.map((category) => <li key={category.id}>
          <div><strong>{category.name}</strong><span>{category.amount} <b>{percentage(category.percent)}</b></span></div>
          <progress max={100} value={Math.min(100, Math.max(0, category.percent))} aria-label={`Participação de ${category.name} nas saídas`} />
        </li>)}</ul> : <p className="analytics-empty">Ainda não há gastos neste mês.</p>}
      </article>
      <article className="analytics-panel usage-panel" aria-label="Percentual das entradas comprometido">
        <div className="analytics-heading"><div><h2>Como você usou as entradas</h2><p>Gastos e aportes em relação às entradas do mês.</p></div></div>
        <div className="usage-ring">
          <svg viewBox="0 0 200 200" role="img" aria-label={usage === null ? "Sem entradas para calcular o percentual" : `${percentage(usage)} das entradas usado em gastos e investimentos`}><circle className="donut-track" cx="100" cy="100" r="78" /><circle className="donut-value" cx="100" cy="100" r="78" strokeDasharray={`${ring / 100 * circumference} ${circumference}`} transform="rotate(-90 100 100)" /></svg>
          <div><strong>{usage === null ? "—" : percentage(usage)}</strong><span>{usage === null ? "sem entradas" : "comprometido"}</span></div>
        </div>
        <dl className="usage-breakdown">
          <div><dt><i className="chart-key chart-key--expense" />Gastos</dt><dd>{analytics.expensePercent === null ? "—" : percentage(analytics.expensePercent)}</dd></div>
          <div><dt><i className="chart-key chart-key--investment" />Investimentos</dt><dd>{analytics.investmentPercent === null ? "—" : percentage(analytics.investmentPercent)}</dd></div>
          <div><dt><i className="chart-key chart-key--income" />{(analytics.remainingPercent ?? 0) < 0 ? "Déficit" : "Disponível"}</dt><dd>{analytics.remainingPercent === null ? "—" : percentage(Math.abs(analytics.remainingPercent))}</dd></div>
        </dl>
        <p className="analytics-chart-note">{usage === null ? "Registre uma entrada para calcular esses percentuais." : usage > 100 ? "Os gastos e aportes ultrapassaram as entradas deste mês." : "Percentuais calculados sobre as entradas deste mês."}</p>
      </article>
      <article className="analytics-panel investment-summary" aria-label="Investimentos acumulados">
        <div className="analytics-heading"><div><h2>Seus investimentos</h2><p>Aportes acumulados, sem rendimentos estimados.</p></div></div>
        <strong>{analytics.totalInvestment}</strong>
        <Comparison value={analytics.investmentChange} />
        <div className="investment-average"><span>Média por mês cadastrado</span><strong>{analytics.averageInvestment}</strong></div>
      </article>
    </div>
    <p className="analytics-footnote">Meses abertos mostram os registros feitos até agora. As comparações consideram o mês de referência anterior.</p>
  </section>;
}
