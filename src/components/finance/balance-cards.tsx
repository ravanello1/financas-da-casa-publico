import type { SummaryView } from "./types";
import { TrendIcon } from "./icons";

export function BalanceCards({ summary }: { summary: SummaryView }) {
  return (
    <div className="balance-grid" aria-label="Saldos do mês">
      <div className="balance-grid__balances">
        <div className="balance-grid__heading">Saldos do mês</div>
        <article className={`summary-card summary-card--balance${summary.isNegative ? " is-negative" : ""}`} aria-label="Saldo de salário e entradas">
          <p>Em dinheiro</p>
          <strong>{summary.cashBalance}</strong>
        </article>
        <article className={`summary-card summary-card--benefits${summary.benefitsIsNegative ? " is-negative" : ""}`} aria-label="Saldo de VA e VR">
          <p>VA / VR</p>
          <strong>{summary.benefitsBalance}</strong>
        </article>
        <p className="balance-grid__note">Disponível após os gastos e investimentos.</p>
      </div>
      <article className="summary-card summary-card--investment" aria-label="KPI de investimento">
        <span className="summary-card__investment-icon"><TrendIcon /></span>
        <p>Investido no mês</p>
        <strong>{summary.investment}</strong>
        <span className="summary-card__note">Aporte realizado neste período.</span>
      </article>
    </div>
  );
}
