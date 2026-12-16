import { LegacyBalanceCards as BalanceCards } from "./legacy-balance-cards";
import { HistoryChart } from "./history-chart";
import { ArrowDownIcon, ArrowUpIcon, TrendIcon } from "./icons";
import type { AnalyticsView, ComparisonView, CreditCardSummaryView, CreditStatementView, MonthOption, StatementPaymentAction, SummaryView } from "./types";
import { CreditCardOverview } from "./credit-card-overview";

const COLORS = ["#d73891", "#7866dc", "#23987d", "#d28a24", "#4b8ac9", "#b85f55"];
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
  const categoryTotal = analytics.categories.reduce((total, category) => total + category.value, 0);
  return (
    <section className="analytics-dashboard" aria-label="Resumo das finanças">
      <BalanceCards summary={summary} />
      {creditCards ? <CreditCardOverview summary={creditCards} settingsHref={settingsHref} monthLabel={monthLabel} statements={statements} month={month} paymentAction={paymentAction} /> : null}
      <div className="analytics-metrics">
        <article className="analytics-metric" aria-label="Entradas do mês"><span><ArrowDownIcon /> Entradas do mês</span><strong>{summary.income}</strong><p>Salário, outras entradas e benefícios.</p></article>
        <article className="analytics-metric" aria-label="Comparação dos gastos"><span><ArrowUpIcon /> Saídas do mês</span><strong>{summary.expenses}</strong><Comparison value={analytics.expenseChange} spending /></article>
        <article className="analytics-metric analytics-metric--accent" aria-label="Total investido"><span><TrendIcon /> Investido até este mês</span><strong>{analytics.totalInvestment}</strong><p>Seus aportes acumulados em {analytics.monthCount} {analytics.monthCount === 1 ? "mês cadastrado" : "meses cadastrados"}.</p></article>
      </div>

      <div className="analytics-grid">
        <article className="analytics-panel analytics-panel--dark" aria-label="Entradas versus saídas">
          <div className="analytics-heading"><div><span className="eyebrow">Seu ritmo financeiro</span><h2>Entradas e saídas</h2><p>Veja como os gastos acompanham suas entradas.</p></div><span className="analytics-tag">Histórico</span></div>
          <HistoryChart points={analytics.history} mode="cashflow" />
        </article>
        <article className="analytics-panel usage-panel" aria-label="Percentual das entradas comprometido">
          <div className="analytics-heading"><div><span className="eyebrow">Equilíbrio do mês</span><h2>Como você usou as entradas</h2></div></div>
          <div className="usage-ring">
            <svg viewBox="0 0 200 200" role="img" aria-label={usage === null ? "Sem entradas para calcular o percentual" : `${percentage(usage)} das entradas usado em gastos e investimentos`}><circle className="donut-track" cx="100" cy="100" r="78" /><circle className="donut-value" cx="100" cy="100" r="78" strokeDasharray={`${ring / 100 * circumference} ${circumference}`} transform="rotate(-90 100 100)" /></svg>
            <div><strong>{usage === null ? "—" : percentage(usage)}</strong><span>{usage === null ? "sem entradas" : "comprometido"}</span></div>
          </div>
          <dl className="usage-breakdown">
            <div><dt><i className="chart-key chart-key--expense" />Gastos</dt><dd>{analytics.expensePercent === null ? "—" : percentage(analytics.expensePercent)}</dd></div>
            <div><dt><i className="chart-key chart-key--investment" />Investimentos</dt><dd>{analytics.investmentPercent === null ? "—" : percentage(analytics.investmentPercent)}</dd></div>
            <div><dt><i className="chart-key chart-key--income" />{(analytics.remainingPercent ?? 0) < 0 ? "Déficit" : "Disponível"}</dt><dd>{analytics.remainingPercent === null ? "—" : percentage(Math.abs(analytics.remainingPercent))}</dd></div>
          </dl>
          <p className="analytics-chart-note">{usage === null ? "Registre uma entrada para calcular esses percentuais." : usage > 100 ? "Os gastos e aportes ultrapassaram as entradas deste mês." : "Gastos e aportes em relação ao total de entradas do mês."}</p>
        </article>
        <article className="analytics-panel" aria-label="Evolução dos investimentos">
          <div className="analytics-heading"><div><span className="eyebrow">Construindo sua reserva</span><h2>Evolução dos investimentos</h2><p>Aportes acumulados, sem estimativa de rendimentos.</p></div><TrendIcon /></div>
          <Comparison value={analytics.investmentChange} />
          <HistoryChart points={analytics.history} mode="investment" />
          <div className="investment-average"><span>Média por mês cadastrado</span><strong>{analytics.averageInvestment}</strong></div>
        </article>
        <article className="analytics-panel" aria-label="Distribuição dos gastos por categoria">
          <div className="analytics-heading"><div><span className="eyebrow">Para onde vai o dinheiro</span><h2>Gastos por categoria</h2><p>{largest ? <><strong>{largest.name}</strong> representa a maior parte dos gastos.</> : "A distribuição aparece quando você registrar gastos."}</p></div></div>
          {largest ? <>
            <div className="category-donut">
              <svg viewBox="0 0 200 200" role="img" aria-label="Participação percentual de cada categoria nos gastos"><circle className="donut-track" cx="100" cy="100" r="78" />{analytics.categories.map((category, i) => {
                const portion = category.value / categoryTotal * circumference;
                const start = analytics.categories.slice(0, i).reduce((total, item) => total + item.value / categoryTotal * circumference, 0);
                return <circle key={category.id} cx="100" cy="100" r="78" fill="none" stroke={COLORS[i % COLORS.length]} strokeWidth="22" strokeDasharray={`${portion} ${circumference}`} strokeDashoffset={-start} transform="rotate(-90 100 100)" />;
              })}</svg>
              <div><strong>{percentage(largest.percent)}</strong><span>{largest.name}</span></div>
            </div>
            <ul className="category-share-list">{analytics.categories.map((category, i) => <li key={category.id}><i style={{ background: COLORS[i % COLORS.length] }} /><div><strong>{category.name}</strong><span>{category.amount}</span></div><b>{percentage(category.percent)}</b></li>)}</ul>
          </> : <div className="analytics-empty"><span><ArrowUpIcon /></span><strong>Ainda não há gastos neste mês</strong><p>Seus gastos aparecerão aqui com valores e percentuais por categoria.</p></div>}
        </article>
      </div>
      <p className="analytics-footnote">Meses abertos mostram os registros feitos até agora. As comparações consideram o mês de referência anterior.</p>
    </section>
  );
}
