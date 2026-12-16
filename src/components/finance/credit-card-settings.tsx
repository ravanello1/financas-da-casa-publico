import { CreditCardForm } from "./credit-card-form";
import { CardConsumption } from "./credit-card-overview";
import type { CreditCardFormAction, CreditCardSummaryView, CreditStatementView, MonthOption, StatementPaymentAction } from "./types";
import { CreditCardIcon } from "./icons";
import { CreditCardTabs } from "./credit-card-tabs";
import { CreditStatements } from "./credit-statements";

export function CreditCardSettings({ summary, createAction, updateActions, statements = [], month, paymentAction }: { summary: CreditCardSummaryView; createAction?: CreditCardFormAction; updateActions?: Record<string, CreditCardFormAction>; statements?: CreditStatementView[]; month?: MonthOption; paymentAction?: StatementPaymentAction }) {
  return <article className="panel credit-card-settings" id="cartoes" aria-label="Configurar Cartão de Crédito">
    <div className="panel__heading"><div><span className="eyebrow">Bancos e limites</span><h2><CreditCardIcon />Cartão de Crédito</h2><p>Cadastre vários cartões e personalize as cores das barras.</p></div></div>
    <CreditCardTabs settings invoices={<CreditStatements cards={summary.cards} statements={statements} month={month} paymentAction={paymentAction} />}>
    <div className="credit-card-settings__list">{summary.cards.map((card) => <div className="credit-card-settings__item" key={card.id}><h3><span className="bank-dot" style={{ background: card.color }} />{card.label}</h3><CardConsumption card={card} /><p className={card.closingDay ? "finance-form__hint" : "finance-form__warning"}>{card.closingDay ? `Fecha dia ${card.closingDay} · vence 7 dias depois` : "Informe o dia de fechamento para gerar as faturas."}</p>{updateActions?.[card.id] ? <details className="settings-add"><summary>Editar banco, limite, fechamento e cor</summary><CreditCardForm action={updateActions[card.id]} initial={card} /></details> : null}</div>)}</div>
    {createAction ? <details className="settings-add" open={!summary.cards.length}><summary>Adicionar cartão de crédito</summary><CreditCardForm key={`new-card:${summary.cards.length}`} action={createAction} /></details> : null}
    </CreditCardTabs>
  </article>;
}
