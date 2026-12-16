import { NavigationLink as Link } from "@/components/navigation-link";

import { ArrowRightIcon, CalendarIcon, LockIcon, PlusIcon } from "./icons";
import { formatPeriodDate } from "@/lib/finance/financial-period";
import type { DashboardView, MonthOption } from "./types";
import { MonthDropdown } from "./month-dropdown";

interface MonthSwitcherProps {
  months: MonthOption[];
  currentMonthId: string;
  view?: DashboardView;
  newMonthHref?: string;
}

export function LegacyMonthSwitcher({ months, currentMonthId, view, newMonthHref }: MonthSwitcherProps) {
  const current = months.find((month) => month.id === currentMonthId);
  const chronological = [...months].sort((a, b) => a.year - b.year || a.month - b.month);
  const index = chronological.findIndex((month) => month.id === currentMonthId);
  const previous = chronological[index - 1];
  const next = chronological[index + 1];
  const suffix = view === "summary" ? "?visao=resumo" : view === "activity" ? "?visao=atividade" : view === "settings" ? "?visao=ajustes" : "";

  return (
    <div className="month-navigation">
      {previous ? <Link prefetch={true} className="button button--outline month-arrow month-arrow--previous" href={`${previous.href}${suffix}`} aria-label={`Mês anterior: ${previous.label}`}><ArrowRightIcon /></Link> : <span className="month-arrow month-arrow--previous is-disabled" aria-label="Não há mês anterior"><ArrowRightIcon /></span>}
      <MonthDropdown>
        <summary aria-label="Escolher mês">
          <span className="month-switcher__icon"><CalendarIcon /></span>
          <span className="month-switcher__copy">
            <span className="eyebrow">Competência</span>
            <strong>{current?.label ?? "Selecione um mês"}</strong>
            {current ? <small className="month-switcher__period">{formatPeriodDate(current.periodStart)} a {formatPeriodDate(current.periodEnd)}</small> : null}
            {current?.status === "CLOSED" ? <span className="status-pill status-pill--closed"><LockIcon /> Fechado</span> : null}
          </span>
          <span className="month-switcher__chevron" aria-hidden="true">⌄</span>
        </summary>
        <nav className="month-switcher__options" aria-label="Histórico mensal">
          {months.length === 0 ? <p>Nenhum mês cadastrado.</p> : months.map((month) => (
            <Link
              key={month.id}
              href={`${month.href}${suffix}`}
              aria-current={month.id === currentMonthId ? "page" : undefined}
              className={month.id === currentMonthId ? "is-current" : undefined}
            >
              <span>{month.label}</span>
              <small>{month.status === "CLOSED" ? "Fechado" : "Aberto"}</small>
            </Link>
          ))}
          {newMonthHref ? <Link prefetch={true} className="month-switcher__new" href={newMonthHref}><PlusIcon /> Novo mês</Link> : null}
        </nav>
      </MonthDropdown>
      {next ? <Link prefetch={true} className="button button--outline month-arrow" href={`${next.href}${suffix}`} aria-label={`Próximo mês: ${next.label}`}><ArrowRightIcon /></Link> : <span className="month-arrow is-disabled" aria-label="Não há próximo mês"><ArrowRightIcon /></span>}
    </div>
  );
}
