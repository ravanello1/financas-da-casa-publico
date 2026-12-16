import { NavigationLink as Link } from "@/components/navigation-link";

import { CreditCardIcon, ArrowRightIcon } from "./icons";
import type { PaymentMethodView } from "./types";

interface MethodBreakdownProps {
  methods: PaymentMethodView[];
  children?: React.ReactNode;
}

export function MethodBreakdown({ methods, children }: MethodBreakdownProps) {
  return (
    <section className="panel methods-panel" id="metodos" aria-label="Gastos por método de pagamento">
      <div className="panel__heading">
        <div>
          <span className="eyebrow">Distribuição</span>
          <h2>Métodos</h2>
          <p>Onde as saídas foram registradas.</p>
        </div>
        <span className="panel__heading-icon"><CreditCardIcon /></span>
      </div>
      {methods.length === 0 ? (
        <div className="empty-state empty-state--compact">
          <strong>Nenhum gasto por método</strong>
          <p>O resumo aparece quando houver saídas no mês.</p>
        </div>
      ) : (
        <ul className="methods-list">
          {methods.map((method) => (
            <li key={method.id}>
              <div className="methods-list__row"><strong>{method.name}</strong><span>{method.amount}{method.editHref ? <Link className="methods-list__edit" href={method.editHref} aria-label={`Editar método ${method.name}`}><ArrowRightIcon /></Link> : null}</span></div>
              <progress className="methods-list__bar" max={100} value={Math.min(100, Math.max(0, method.sharePercent))} aria-label={`${method.name} nas saídas`} aria-valuetext={`${method.sharePercent.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`} />
            </li>
          ))}
        </ul>
      )}
      {children}
    </section>
  );
}
