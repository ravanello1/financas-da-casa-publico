"use client";

import { useRef, useState, type CSSProperties } from "react";
import { NavigationLink as Link } from "@/components/navigation-link";
import type { CreditCardSummaryView, CreditCardView, CreditStatementView, MonthOption, StatementPaymentAction } from "./types";
import { CreditCardIcon } from "./icons";
import { CreditCardTabs } from "./credit-card-tabs";
import { CreditStatements } from "./credit-statements";

const percent = (value: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(value) + "%";

export function CardConsumption({ card }: { card: CreditCardView }) {
  return <div className="card-consumption" style={{ "--card-color": card.color } as CSSProperties}>
    <div><span>{card.overLimit ? "Limite ultrapassado" : `${percent(card.usagePercent)} do limite em uso`}</span><strong>{card.used} / {card.limit}</strong></div>
    <progress max={100} value={Math.min(100, card.usagePercent)} aria-label={`Consumo do limite de ${card.label}`} />
  </div>;
}

export function CreditCardOverview({ summary, settingsHref, monthLabel, statements = [], month, paymentAction }: { summary: CreditCardSummaryView; settingsHref?: string; monthLabel?: string; statements?: CreditStatementView[]; month?: MonthOption; paymentAction?: StatementPaymentAction }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<"used" | "available">("used");
  const open = (next: "used" | "available") => { setMode(next); dialogRef.current?.showModal(); };
  return <section id="cartoes" className="analytics-panel credit-card-overview" aria-label="Cartão de Crédito">
    <div className="analytics-heading"><div><span className="eyebrow">Seus bancos</span><h2><CreditCardIcon />Cartão de Crédito</h2><p>Limites atuais de todos os cartões. Parcelas futuras também comprometem o limite até serem pagas.</p></div>{settingsHref ? <Link className="text-link" href={settingsHref}>Gerenciar cartões</Link> : null}</div>
    <CreditCardTabs invoices={<CreditStatements cards={summary.cards} statements={statements} month={month} paymentAction={paymentAction} />}>
    <div className="credit-limit-kpis">
      <button className="credit-limit-kpi" onClick={() => open("used")} aria-haspopup="dialog" aria-label="Ver detalhes do limite gasto"><span>Limite gasto</span><strong>{summary.used}</strong><small>Parcelas ainda não pagas · ver detalhes</small></button>
      <button className="credit-limit-kpi credit-limit-kpi--available" onClick={() => open("available")} aria-haspopup="dialog" aria-label="Ver detalhes do limite disponível"><span>Limite disponível</span><strong>{summary.available}</strong><small>De {summary.limit} de limite total · ver detalhes</small></button>
    </div>
    {summary.cards.length ? <ul className="credit-card-bars">{summary.cards.map((card) => <li key={card.id}><div className="credit-card-bars__heading"><span className="bank-dot" style={{ background: card.color }} /><strong>{card.label}</strong><span>{card.available} disponível</span></div><CardConsumption card={card} /></li>)}</ul> : <div className="credit-card-empty"><p>Cadastre os bancos e os limites para acompanhar seus cartões aqui.</p>{settingsHref ? <Link className="button button--outline" href={settingsHref}>Adicionar cartão</Link> : null}</div>}
    </CreditCardTabs>
    <dialog ref={dialogRef} className="credit-card-dialog" aria-labelledby="credit-card-dialog-title" onClick={(event) => { if (event.target === event.currentTarget) dialogRef.current?.close(); }}>
      <div className="credit-card-dialog__content">
        <div className="credit-card-dialog__heading"><div><span className="eyebrow">Cartão de Crédito</span><h2 id="credit-card-dialog-title">{mode === "used" ? "Detalhes do limite gasto" : "Detalhes do limite disponível"}</h2></div><button className="dialog-close" type="button" aria-label="Fechar detalhes dos cartões" onClick={() => dialogRef.current?.close()}>×</button></div>
        <p className="credit-card-dialog__note">Os limites mostram a situação atual. Os gastos e categorias abaixo se referem a {monthLabel ?? "este mês"}.</p>
        <div className="credit-card-dialog__total"><span>{mode === "used" ? "Limite gasto" : "Limite disponível"}</span><strong>{mode === "used" ? summary.used : summary.available}</strong></div>
        {summary.cards.length ? summary.cards.map((card) => <article className="credit-card-detail" key={card.id} aria-label={`Detalhes de ${card.label}`}>
          <h3><span className="bank-dot" style={{ background: card.color }} />{card.label}</h3>
          <dl><div><dt>Limite total</dt><dd>{card.limit}</dd></div><div><dt>Limite gasto</dt><dd>{card.used}</dd></div><div><dt>Disponível</dt><dd>{card.available}</dd></div><div><dt>Gastos neste mês</dt><dd>{card.monthlyExpense}</dd></div></dl>
          <CardConsumption card={card} />
          {card.categories.length ? <><p className="credit-card-leading">Maior gasto neste mês: <strong>{card.categories[0].name}</strong> ({percent(card.categories[0].percent)}).</p><ul className="credit-card-categories">{card.categories.map((category) => <li key={category.name}><div><span>{category.name}</span><strong>{category.amount} · {percent(category.percent)}</strong></div><progress max={100} value={category.percent} style={{ "--card-color": card.color } as CSSProperties} aria-label={`Participação de ${category.name} nos gastos de ${card.label}`} /></li>)}</ul></> : <p className="credit-card-leading">Nenhum gasto vinculado a este cartão no mês selecionado.</p>}
        </article>) : <p className="credit-card-dialog__note">Nenhum cartão cadastrado.</p>}
      </div>
    </dialog>
  </section>;
}
