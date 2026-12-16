"use client";

import { useOptimistic, useState, useTransition, type CSSProperties } from "react";
import type { CreditCardView, CreditStatementView, MonthOption, StatementPaymentAction } from "./types";
import { todayInBrazil } from "@/lib/finance/credit-statement";
import { ArrowRightIcon, CalendarIcon, CheckIcon, CreditCardIcon } from "./icons";

function StatementPayment({ statement, month, action }: { statement: CreditStatementView; month: MonthOption; action?: StatementPaymentAction }) {
  const [pending, startTransition] = useTransition();
  const [paid, setPaid] = useOptimistic(statement.paid);
  const [error, setError] = useState("");
  const [paymentOn, setPaymentOn] = useState(statement.paymentOn ?? todayInBrazil());
  const closed = month.status === "CLOSED" || statement.paymentMonth?.status === "CLOSED";
  return <div className="statement-payment">
    {!statement.paid ? <div className="field"><label htmlFor={`statement-date-${statement.id}`}>Data do pagamento</label><input type="date" id={`statement-date-${statement.id}`} value={paymentOn} onChange={(event) => setPaymentOn(event.target.value)} disabled={pending || closed} required /></div> : null}
    <label className="checkbox-field statement-paid-toggle"><input type="checkbox" checked={paid} disabled={!action || pending || closed || (!statement.paid && !paymentOn)} aria-busy={pending} onChange={(event) => {
      const next = event.target.checked;
      setError("");
      startTransition(async () => {
        setPaid(next);
        try { const result = await action!(statement.id, next, next ? paymentOn : undefined); if (result.error) setError(result.error); }
        catch { setError("Não foi possível atualizar o pagamento. Tente novamente."); }
      });
    }} />Fatura paga</label>
    {pending ? <p className="finance-form__hint" role="status">Atualizando saída e limite…</p> : <p className="finance-form__hint">{statement.paid ? `Saída registrada em ${statement.paymentMonth?.label ?? "um mês anterior"}. Desmarcar desfaz o pagamento e volta a comprometer o limite.` : `Ao marcar, ${statement.total} entra nas saídas de ${month.label} e libera esse valor do limite.`}</p>}
    {closed ? <p className="finance-form__hint">Reabra o mês do pagamento antes de alterar esta fatura.</p> : null}
    {error ? <p className="finance-form__warning" role="alert">{error}</p> : null}
  </div>;
}

export function CreditStatements({ cards, statements, month, paymentAction }: { cards: CreditCardView[]; statements: CreditStatementView[]; month?: MonthOption; paymentAction?: StatementPaymentAction }) {
  const [cardId, setCardId] = useState(cards.find((card) => statements.some((statement) => statement.cardId === card.id))?.id ?? cards[0]?.id ?? "");
  const [selection, setSelection] = useState<Record<string, string>>({});
  const card = cards.find((item) => item.id === cardId) ?? cards[0];
  const invoices = statements.filter((item) => item.cardId === card?.id);
  const defaultInvoice = invoices.find((item) => !item.paid && month && item.dueOn >= month.periodStart && item.dueOn <= month.periodEnd) ?? invoices.find((item) => month && item.dueOn >= month.periodStart && item.dueOn <= month.periodEnd) ?? invoices.find((item) => !item.paid) ?? invoices.at(-1);
  const statement = invoices.find((item) => item.id === selection[card?.id ?? ""]) ?? defaultInvoice;
  if (!cards.length) return <div className="credit-card-empty"><CreditCardIcon /><p>Cadastre um cartão e seu fechamento para acompanhar as faturas.</p></div>;
  return <section className="credit-statements" aria-label="Faturas dos cartões">
    <p className="credit-card-dialog__note">Compras consomem limite. Apenas a fatura marcada como paga entra nas saídas; as parcelas das próximas faturas continuam reservando limite.</p>
    <div className="form-row"><div className="field"><label htmlFor={`invoice-card-${month?.id ?? "all"}`}>Cartão</label><select id={`invoice-card-${month?.id ?? "all"}`} value={card?.id ?? ""} onChange={(event) => setCardId(event.target.value)}>{cards.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></div>
      {statement ? <div className="field"><label htmlFor={`invoice-cycle-${month?.id ?? "all"}`}>Fatura</label><select id={`invoice-cycle-${month?.id ?? "all"}`} value={statement.id} onChange={(event) => setSelection((previous) => ({ ...previous, [card.id]: event.target.value }))}>{invoices.map((item) => <option key={item.id} value={item.id}>{item.label} · {item.dueLabel.slice(0, 5)}</option>)}</select></div> : null}
    </div>
    {!card?.closingDay ? <p className="finance-form__warning">Informe o dia de fechamento na edição deste cartão para gerar suas faturas.</p> : null}
    {statement ? <article className="credit-statement" style={{ "--card-color": statement.color } as CSSProperties} aria-label={`Fatura de ${statement.cardLabel}`}>
      <div className="credit-statement__heading"><div><span className="eyebrow">{statement.cardLabel}</span><h3>{statement.label}</h3></div><span className={statement.paid ? "installment-status is-paid" : "installment-status"}>{statement.paid ? <><CheckIcon />Paga</> : "A pagar"}</span></div>
      <div className="credit-statement__amount"><span>Total da fatura</span><strong>{statement.total}</strong></div>
      <dl className="credit-statement__dates"><div><dt><CalendarIcon />Fechamento</dt><dd>{statement.closingLabel}</dd></div><div><dt><CalendarIcon />Vencimento</dt><dd>{statement.dueLabel}</dd></div></dl>
      <p className="finance-form__hint">Vencimento 7 dias corridos após o fechamento.</p>
      {month ? <StatementPayment key={statement.id} statement={statement} month={month} action={paymentAction} /> : null}
      <details className="credit-statement__purchases"><summary><ArrowRightIcon />Compras da fatura <span>{statement.items.length}</span></summary><ul className="credit-statement__items" aria-label="Compras desta fatura">{statement.items.map((item) => <li key={item.id}><div><strong>{item.description}</strong><span>{item.category} · parcela {item.number} de {item.count}</span></div><b>{item.amount}</b></li>)}</ul></details>
    </article> : <div className="credit-card-empty"><p>Ainda não há compras para este cartão. A fatura será montada automaticamente quando você lançar uma compra no crédito.</p></div>}
  </section>;
}
