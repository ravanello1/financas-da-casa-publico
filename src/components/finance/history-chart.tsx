"use client";

import { useId, useState } from "react";
import type { HistoryPointView } from "./types";

const WIDTH = 600;
const HEIGHT = 220;
const TOP = 20;
const BOTTOM = 190;
const LEFT = 58;
const RIGHT = 582;

export function HistoryChart({ points, mode }: { points: HistoryPointView[]; mode: "cashflow" | "investment" }) {
  const [selection, setSelection] = useState<string | null>(null);
  const gradient = useId().replaceAll(":", "");
  const selected = Math.max(0, points.findIndex((point) => point.id === selection));
  const index = selection && points.some((point) => point.id === selection) ? selected : points.length - 1;
  const point = points[index];
  const maximum = Math.max(1, ...points.flatMap((item) => mode === "cashflow" ? [item.income, item.expense] : [item.accumulatedInvestment]));
  const x = (i: number) => points.length === 1 ? (LEFT + RIGHT) / 2 : LEFT + i * (RIGHT - LEFT) / (points.length - 1);
  const y = (value: number) => BOTTOM - value / maximum * (BOTTOM - TOP);
  const line = (field: "income" | "expense" | "accumulatedInvestment") => points.map((item, i) => `${i === 0 ? "M" : "L"}${x(i)},${y(item[field])}`).join(" ");
  const axis = (value: number) => new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 }).format(value);

  if (!point) return <p className="analytics-empty">Cadastre um mês para começar seu histórico.</p>;

  return (
    <div className="history-chart">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={mode === "cashflow" ? "Evolução das entradas e saídas nos meses cadastrados" : "Evolução dos aportes acumulados nos meses cadastrados"}>
        <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="currentColor" stopOpacity=".2" /><stop offset="100%" stopColor="currentColor" stopOpacity="0" /></linearGradient></defs>
        {[0, .5, 1].map((fraction) => <g key={fraction}><line className="chart-grid-line" x1={LEFT} x2={RIGHT} y1={y(maximum * fraction)} y2={y(maximum * fraction)} /><text className="chart-axis-label" x={LEFT - 10} y={y(maximum * fraction) + 4} textAnchor="end">{axis(maximum * fraction)}</text></g>)}
        <line className="chart-selection-line" x1={x(index)} x2={x(index)} y1={TOP} y2={BOTTOM} />
        {mode === "investment" ? <path className="chart-investment-fill" d={`${line("accumulatedInvestment")} L${x(points.length - 1)},${BOTTOM} L${x(0)},${BOTTOM} Z`} fill={`url(#${gradient})`} /> : null}
        <path className={mode === "cashflow" ? "chart-line chart-line--income" : "chart-line chart-line--investment"} d={line(mode === "cashflow" ? "income" : "accumulatedInvestment")} />
        {mode === "cashflow" ? <path className="chart-line chart-line--expense" d={line("expense")} /> : null}
        {points.map((item, i) => <g key={item.id}><circle className={mode === "cashflow" ? "chart-dot chart-dot--income" : "chart-dot chart-dot--investment"} cx={x(i)} cy={y(mode === "cashflow" ? item.income : item.accumulatedInvestment)} r={i === index ? 6 : 4} />{mode === "cashflow" ? <circle className="chart-dot chart-dot--expense" cx={x(i)} cy={y(item.expense)} r={i === index ? 6 : 4} /> : null}</g>)}
      </svg>
      <div className="chart-periods" aria-label="Escolher mês no gráfico">
        {points.map((item) => <button key={item.id} type="button" aria-pressed={point.id === item.id} onClick={() => setSelection(item.id)} aria-label={`Ver valores de ${item.label}`}>{item.shortLabel}</button>)}
      </div>
      <div className="chart-readout" aria-live="polite" aria-atomic="true">
        <span>{point.label}</span>
        <dl>{mode === "cashflow" ? <><div><dt><i className="chart-key chart-key--income" />Entradas</dt><dd>{point.incomeLabel}</dd></div><div><dt><i className="chart-key chart-key--expense" />Saídas</dt><dd>{point.expenseLabel}</dd></div></> : <><div><dt>Total investido</dt><dd>{point.accumulatedInvestmentLabel}</dd></div><div><dt>Aporte do mês</dt><dd>{point.investmentLabel}</dd></div></>}</dl>
      </div>
      {points.length === 1 ? <p className="analytics-chart-note">Seu primeiro ponto no histórico. Os próximos meses mostrarão a evolução.</p> : <p className="analytics-chart-note">Toque em um mês para ver os valores. Até 6 meses cadastrados.</p>}
    </div>
  );
}
