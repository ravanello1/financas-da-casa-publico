import type { EntryView } from "./types";

export function InstallmentDetails({ entry }: { entry: EntryView }) {
  const installment = entry.installment;
  if (!installment) return null;
  return <div className="installment-details" aria-label={`Parcelamento de ${entry.description}`}>
    <div className="installment-details__heading"><strong>Parcela {installment.number} de {installment.count}</strong><span className={installment.paid ? "installment-status is-paid" : "installment-status"}>{installment.paid ? "Paga" : "Prevista"}</span></div>
    <p className="installment-details__card">{installment.cardLabel}</p>
    <dl><div><dt>Já pago até este mês</dt><dd>{installment.paidAmount}</dd></div><div><dt>Total da compra</dt><dd>{installment.total}</dd></div><div><dt>Falta pagar</dt><dd>{installment.remainingAmount}</dd></div></dl>
    <progress max={100} value={installment.progress} aria-label={`Percentual pago de ${entry.description}`} />
    {installment.dueOn ? <p className="finance-form__hint">Vencimento da fatura: {installment.dueOn.split("-").reverse().join("/")}. O pagamento é registrado na aba Faturas do cartão.</p> : null}
  </div>;
}
