import type { SummaryView } from "./types";
import { TrendIcon } from "./icons";

export function LegacyBalanceCards({ summary }: { summary: SummaryView }) {
  return (
    <div className="balance-grid">
      <article className={`summary-card summary-card--balance${summary.isNegative ? " is-negative" : ""}`} aria-label="Saldo de salário e entradas">
        <p>Saldo · salário + entradas</p>
        <strong>{summary.cashBalance}</strong>
        <span className="summary-card__note">Dinheiro disponível após gastos e investimentos.</span>
      </article>
      <article className={`summary-card summary-card--benefits${summary.benefitsIsNegative ? " is-negative" : ""}`} aria-label="Saldo de VA e VR">
        <p>Saldo · VA / VR</p>
        <strong>{summary.benefitsBalance}</strong>
        <span className="summary-card__note">Benefícios recebidos menos gastos com VA e VR.</span>
      </article>
      <article className="summary-card summary-card--investment" aria-label="KPI de investimento">
        <span className="summary-card__investment-icon"><TrendIcon /></span>
        <p>Investimento</p>
        <strong>{summary.investment}</strong>
        <span className="summary-card__note">Valor destinado a investimentos neste mês.</span>
      </article>
    </div>
  );
}
