import { NavigationLink as Link } from "@/components/navigation-link";
import { InstallmentDetails } from "./installment-details";
import type { EntryView } from "./types";

export function CreditPurchases({ entries, invoicesHref }: { entries: EntryView[]; invoicesHref?: string }) {
  if (!entries.length) return null;
  return <section className="panel credit-purchases" aria-label="Compras no crédito deste mês">
    <div className="analytics-heading"><div><span className="eyebrow">Crédito</span><h2>Suas compras, parcela a parcela</h2><p>Compras no crédito consomem limite e compõem a fatura. Apenas o pagamento da fatura conta nas saídas.</p></div>{invoicesHref ? <Link className="text-link" href={invoicesHref}>Cartão de Crédito</Link> : null}</div>
    <ul>{entries.map((entry) => <li key={entry.id}><div className="credit-purchases__title"><div><h3>{entry.description}</h3><span>{entry.installment?.paid ? "Fatura paga" : "Na fatura do cartão"}</span></div><strong>{entry.amount}</strong></div><InstallmentDetails entry={entry} />{entry.editHref ? <Link className="text-link" href={entry.editHref}>Ver parcela</Link> : null}</li>)}</ul>
  </section>;
}
