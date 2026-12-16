"use client";

import { useState } from "react";
import { HistoryChart } from "./history-chart";
import type { HistoryPointView } from "./types";

export function EvolutionPanel({ points }: { points: HistoryPointView[] }) {
  const [mode, setMode] = useState<"cashflow" | "investment">("cashflow");
  return <article className="analytics-panel evolution-panel" aria-label={mode === "cashflow" ? "Entradas versus saídas" : "Evolução dos investimentos"}>
    <div className="analytics-heading"><div><h2>Evolução</h2><p>Valores dos meses cadastrados, sem estimativa de rendimentos.</p></div><span className="evolution-panel__period">Últimos {points.length} {points.length === 1 ? "mês" : "meses"}</span></div>
    <div className="evolution-panel__tabs" role="tablist" aria-label="Indicador da evolução">
      <button type="button" role="tab" aria-selected={mode === "cashflow"} onClick={() => setMode("cashflow")}>Entradas e saídas</button>
      <button type="button" role="tab" aria-selected={mode === "investment"} onClick={() => setMode("investment")}>Investimentos</button>
    </div>
    <HistoryChart points={points} mode={mode} />
  </article>;
}
