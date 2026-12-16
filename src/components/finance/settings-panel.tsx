import { NavigationLink as Link } from "@/components/navigation-link";
import { SignOutButton } from "@/components/sign-out-button";
import { formatPeriodDate } from "@/lib/finance/financial-period";
import { CategoryBudget } from "./category-budget";
import { CategoryForm, MonthPeriodForm, PaymentMethodForm } from "./forms";
import { MethodBreakdown } from "./method-breakdown";
import { ArrowRightIcon, CalendarIcon, CreditCardIcon, GearIcon, HomeIcon, LockIcon, PlusIcon, TagsIcon } from "./icons";
import type { CategoryView, CreditCardSummaryView, CreditStatementView, FinanceActions, MonthOption, PaymentMethodView } from "./types";
import { CreditCardSettings } from "./credit-card-settings";

export type SettingsSection = "cartoes" | "periodo" | "categorias" | "metodos" | "casa";

export function SettingsPanel({ section, monthHref, newMonthHref, month, categories, methods, creditCards, statements = [], actions, globalCategoriesHref, invitationsHref, exportHref, importHref, inboxHref }: {
  section?: SettingsSection; monthHref: string; newMonthHref?: string;
  month: MonthOption; categories: CategoryView[]; methods: PaymentMethodView[]; actions?: FinanceActions;
  globalCategoriesHref?: string; invitationsHref?: string; exportHref?: string; importHref?: string; inboxHref?: string;
  creditCards?: CreditCardSummaryView; statements?: CreditStatementView[];
}) {
  const closed = month.status === "CLOSED";
  const base = `${monthHref}?visao=ajustes`;
  const back = <Link className="settings-back" href={base}>← Voltar aos ajustes</Link>;
  if (section === "cartoes") return <section className="settings-detail" aria-label="Cartões de crédito">{back}<CreditCardSettings summary={creditCards ?? { cards: [], limit: "R$ 0,00", used: "R$ 0,00", available: "R$ 0,00" }} createAction={actions?.createCreditCard} updateActions={actions?.updateCreditCards} statements={statements} month={month} paymentAction={actions?.setCreditStatementPaid} /></section>;
  if (section === "periodo") return <section className="settings-detail" aria-label="Período financeiro">{back}<article className="panel settings-period-panel"><div className="panel__heading"><div><span className="eyebrow">Seu mês</span><h2>Período financeiro</h2><p>O orçamento acompanha o dia em que o salário cai.</p></div></div><div className="settings-period-dates"><div><small>Começa</small><strong>{formatPeriodDate(month.periodStart)}</strong></div><span>→</span><div><small>Termina</small><strong>{formatPeriodDate(month.periodEnd)}</strong></div></div>{closed ? <p className="settings-closed-hint">Reabra este mês para ajustar seu período.</p> : actions?.updateMonthPeriod ? <MonthPeriodForm action={actions.updateMonthPeriod} monthId={month.id} initial={month} /> : null}</article>{closed && actions?.reopenMonth ? <form action={actions.reopenMonth} className="settings-month-state"><input type="hidden" name="monthId" value={month.id} /><button className="button button--outline" type="submit"><LockIcon />Reabrir mês</button></form> : !closed && actions?.closeMonth ? <details className="settings-month-state"><summary><LockIcon />Fechar mês</summary><form action={actions.closeMonth}><input type="hidden" name="monthId" value={month.id} /><p>Este mês ficará disponível para consulta até ser reaberto.</p><button className="button button--outline" type="submit">Confirmar fechamento</button></form></details> : null}</section>;
  if (section === "categorias") return <section className="settings-detail" aria-label="Categorias">{back}<CategoryBudget categories={categories} canEdit={!closed} globalCategoriesHref={globalCategoriesHref}>{!closed && actions?.createCategory ? <details className="settings-add"><summary><PlusIcon />Adicionar categoria</summary><CategoryForm action={actions.createCategory} monthId={month.id} /></details> : null}</CategoryBudget></section>;
  if (section === "metodos") return <section className="settings-detail" aria-label="Métodos de pagamento">{back}<MethodBreakdown methods={methods}>{actions?.createPaymentMethod ? <details className="settings-add"><summary><PlusIcon />Adicionar método</summary><PaymentMethodForm action={actions.createPaymentMethod} /></details> : null}</MethodBreakdown></section>;
  if (section === "casa") return <section className="settings-detail" aria-label="Sua casa">{back}<article className="panel settings-admin-panel"><div className="panel__heading"><div><span className="eyebrow">Casa e acesso</span><h2>Nossa casa</h2><p>Gerencie pessoas e dados da família.</p></div></div><nav className="settings-admin-links" aria-label="Administração">{invitationsHref ? <Link href={invitationsHref}>Moradores e convites <ArrowRightIcon /></Link> : null}{inboxHref ? <Link href={inboxHref}>Caixa de entrada do banco <ArrowRightIcon /></Link> : null}{importHref ? <Link href={importHref}>Importar do banco (Open Finance) <ArrowRightIcon /></Link> : null}{exportHref ? <a href={exportHref}>Exportar dados deste mês <ArrowRightIcon /></a> : null}<SignOutButton /></nav></article></section>;
  return <nav className="settings-index" aria-label="Opções de ajustes">
    <p className="settings-index__label">Finanças</p>
    <Link href={`${base}&secao=cartoes`} className="settings-row"><CreditCardIcon /><span><strong>Cartões de crédito</strong><small>{creditCards?.cards.length ?? 0} {(creditCards?.cards.length ?? 0) === 1 ? "cartão" : "cartões"} · limites e faturas</small></span><ArrowRightIcon /></Link>
    <Link href={`${base}&secao=categorias`} className="settings-row"><TagsIcon /><span><strong>Categorias</strong><small>Previsões do mês e padrões da casa</small></span><ArrowRightIcon /></Link>
    <Link href={`${base}&secao=metodos`} className="settings-row"><GearIcon /><span><strong>Métodos de pagamento</strong><small>Débito, crédito, VA e VR</small></span><ArrowRightIcon /></Link>
    <p className="settings-index__label">Seu mês</p>
    <Link href={`${base}&secao=periodo`} className="settings-row"><CalendarIcon /><span><strong>Período financeiro</strong><small>{month.label} · {formatPeriodDate(month.periodStart)} a {formatPeriodDate(month.periodEnd)}</small></span><ArrowRightIcon /></Link>
    {newMonthHref ? <Link href={newMonthHref} className="settings-row"><PlusIcon /><span><strong>Criar próximo mês</strong><small>Defina a próxima competência e o período</small></span><ArrowRightIcon /></Link> : null}
    <p className="settings-index__label">Casa e acesso</p>
    <Link href={`${base}&secao=casa`} className="settings-row"><HomeIcon /><span><strong>Nossa casa</strong><small>Moradores, convites, importação e exportação</small></span><ArrowRightIcon /></Link>
  </nav>;
}
