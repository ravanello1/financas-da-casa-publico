import { NavigationLink as Link } from "@/components/navigation-link";
import { SignOutButton } from "@/components/sign-out-button";
import { CategoryBudget } from "./category-budget";
import { CategoryForm, MonthPeriodForm, PaymentMethodForm } from "./forms";
import { MethodBreakdown } from "./method-breakdown";
import { CalendarIcon, GearIcon, LockIcon, PlusIcon } from "./icons";
import type { CategoryView, CreditCardSummaryView, CreditStatementView, FinanceActions, MonthOption, PaymentMethodView } from "./types";
import { CreditCardSettings } from "./credit-card-settings";

export function LegacySettingsPanel({ month, categories, methods, creditCards, statements = [], actions, globalCategoriesHref, invitationsHref, exportHref, importHref, inboxHref }: {
  month: MonthOption; categories: CategoryView[]; methods: PaymentMethodView[]; actions?: FinanceActions;
  globalCategoriesHref?: string; invitationsHref?: string; exportHref?: string; importHref?: string; inboxHref?: string;
  creditCards?: CreditCardSummaryView;
  statements?: CreditStatementView[];
}) {
  const closed = month.status === "CLOSED";
  return <section className="settings-grid" aria-label="Ajustes da casa">
    {creditCards ? <CreditCardSettings summary={creditCards} createAction={actions?.createCreditCard} updateActions={actions?.updateCreditCards} statements={statements} month={month} paymentAction={actions?.setCreditStatementPaid} /> : null}
    <article className="panel settings-period-panel">
      <div className="panel__heading"><div><span className="eyebrow">Salário e orçamento</span><h2><CalendarIcon /> Ajustar período</h2><p>Defina o dia do salário e até quando este orçamento vai contar.</p></div></div>
      {closed ? <p className="settings-closed-hint">Reabra este mês para ajustar seu período.</p> : actions?.updateMonthPeriod ? <MonthPeriodForm action={actions.updateMonthPeriod} monthId={month.id} initial={month} /> : null}
    </article>
    <article className="panel settings-admin-panel">
      <div className="panel__heading"><div><span className="eyebrow">Administração</span><h2><GearIcon /> Sua casa</h2><p>Gerencie o acesso e os dados da família.</p></div></div>
      <nav className="settings-admin-links" aria-label="Administração">
        {invitationsHref ? <Link href={invitationsHref}>Convidar pessoa</Link> : null}
        {inboxHref ? <Link href={inboxHref}>Caixa de entrada do banco</Link> : null}
        {importHref ? <Link href={importHref}>Importar do banco</Link> : null}
        {exportHref ? <a href={exportHref}>Exportar mês</a> : null}
        <SignOutButton />
      </nav>
      {closed && actions?.reopenMonth ? <form action={actions.reopenMonth} className="settings-month-state"><input type="hidden" name="monthId" value={month.id} /><button className="button button--outline" type="submit"><LockIcon />Reabrir mês</button></form> : !closed && actions?.closeMonth ? <details className="settings-month-state"><summary><LockIcon />Fechar mês</summary><form action={actions.closeMonth}><input type="hidden" name="monthId" value={month.id} /><p>Este mês ficará disponível apenas para consulta até ser reaberto.</p><button className="button button--outline" type="submit">Confirmar fechamento</button></form></details> : null}
    </article>
    <CategoryBudget categories={categories} canEdit={!closed} globalCategoriesHref={globalCategoriesHref}>
      {!closed && actions?.createCategory ? <details className="settings-add"><summary><PlusIcon /> Adicionar categoria</summary><CategoryForm action={actions.createCategory} monthId={month.id} /></details> : null}
    </CategoryBudget>
    <MethodBreakdown methods={methods}>
      {actions?.createPaymentMethod ? <details className="settings-add"><summary><PlusIcon /> Adicionar método</summary><PaymentMethodForm action={actions.createPaymentMethod} /></details> : null}
    </MethodBreakdown>
  </section>;
}
