import { NavigationLink as Link } from "@/components/navigation-link";
import { currentFinancialMonth } from "@/lib/finance/current-month";
import { EntryTimeline } from "./entry-timeline";
import { CreditPurchases } from "./credit-purchases";
import { CalendarIcon, DocumentIcon, GearIcon, HomeIcon, LockIcon, PlusIcon } from "./icons";
import { LegacyMobileHeader as MobileHeader, LegacyMobileNavigation as MobileNavigation } from "./legacy-mobile-navigation";
import { LegacyMonthSwitcher as MonthSwitcher } from "./legacy-month-switcher";
import { MonthlyOverview } from "./legacy-monthly-overview";
import { LegacySettingsPanel as SettingsPanel } from "./legacy-settings-panel";
import { SummaryOverview } from "./legacy-summary-overview";
import { VisualPreference } from "./visual-preference";
import type { AnalyticsView, CategoryView, CreditCardSummaryView, CreditStatementView, DashboardView, EntryView, FinanceActions, MonthOption, PaymentMethodView, SummaryView } from "./types";

export interface FinanceDashboardProps {
  householdName: string;
  userName?: string;
  months: MonthOption[];
  currentMonthId: string;
  summary: SummaryView;
  analytics?: AnalyticsView;
  entries: EntryView[];
  creditEntries?: EntryView[];
  creditCards?: CreditCardSummaryView;
  statements?: CreditStatementView[];
  categories: CategoryView[];
  methods: PaymentMethodView[];
  actions?: FinanceActions;
  newMonthHref?: string;
  newEntryHref?: string;
  exportHref?: string; importHref?: string;
  /** Bank transactions waiting in the inbox. */
  inbox?: { href: string; count: number };
  invitationsHref?: string;
  globalCategoriesHref?: string;
  notice?: string;
  view?: DashboardView;
  settingsSection?: "cartoes" | "periodo" | "categorias" | "metodos" | "casa";
  monthHref: string;
}

const TITLES: Record<Exclude<DashboardView, "cards">, [string, string]> = {
  monthly: ["Visão do mês", "Seus saldos, entradas, saídas e investimentos em um só lugar."],
  summary: ["Resumo", "Entenda seu ritmo financeiro e acompanhe sua evolução."],
  activity: ["Atividade", "Cada movimentação do mês, organizada por data."],
  settings: ["Ajustes", "Organize o período, as categorias e as opções da sua casa."],
};

export function LegacyFinanceDashboard({ householdName, userName, months, currentMonthId, summary, analytics, entries, creditEntries = [], creditCards, statements = [], categories, methods, actions, newMonthHref, newEntryHref, exportHref, importHref, invitationsHref, globalCategoriesHref, notice, inbox, view = "monthly", monthHref }: FinanceDashboardProps) {
  const legacyView = view === "cards" ? "summary" : view;
  const month = months.find((item) => item.id === currentMonthId);
  const isClosed = month?.status === "CLOSED";
  const current = currentFinancialMonth(months) ?? month;
  const visibleCategories = categories.filter((category) => category.active || category.actual !== "R$ 0,00");
  const sections = [
    { view: "monthly", title: "Visão do mês", href: monthHref, Icon: CalendarIcon },
    { view: "summary", title: "Resumo", href: `${monthHref}?visao=resumo`, Icon: HomeIcon },
    { view: "activity", title: "Atividade", href: `${monthHref}?visao=atividade`, Icon: DocumentIcon },
    { view: "settings", title: "Ajustes", href: `${monthHref}?visao=ajustes`, Icon: GearIcon },
  ];

  return <div className="finance-app">
    <a className="skip-link" href="#conteudo">Pular para o conteúdo</a>
    <aside className="finance-sidebar" aria-label="Navegação principal">
      <Link prefetch={true} className="finance-brand" href={`${monthHref}?visao=resumo`} aria-label="Início do painel"><span className="finance-brand__symbol"><HomeIcon /></span><span><strong>casa.</strong><small>finanças em família</small></span></Link>
      <div className="finance-sidebar__group"><span className="finance-sidebar__label">Seu espaço</span><nav aria-label="Seções do painel">
        {sections.map(({ view: section, title, href, Icon }) => <Link prefetch={true} key={section} className={legacyView === section ? "is-active" : undefined} aria-current={legacyView === section ? "page" : undefined} href={href}><Icon />{title}</Link>)}
      </nav></div>
      <div className="finance-sidebar__foot"><span className="finance-sidebar__household-icon"><HomeIcon /></span><span><strong>{householdName}</strong><small>{userName ? `Olá, ${userName}` : "Sua casa"}</small></span></div>
    </aside>
    <div className="finance-app-scroll" key={`${currentMonthId}:${view}`}>
    <MobileHeader householdName={householdName} userName={userName} />
    <main className="finance-main" id="conteudo"><div className="finance-content" id="visao-geral">
      <div className="finance-page-header"><div><div className="finance-page-header__title"><h1>{TITLES[legacyView][0]}</h1><MonthSwitcher months={months} currentMonthId={currentMonthId} view={legacyView} newMonthHref={newMonthHref} /></div><p>{TITLES[legacyView][1]}</p></div><div className="finance-page-header__actions">{!isClosed && newEntryHref ? <Link prefetch={true} className="button button--primary" href={newEntryHref}><PlusIcon />Novo lançamento</Link> : null}</div></div>
      {notice ? <div className="notice-banner" role="status">{notice}</div> : null}
      {inbox?.count ? <Link className="notice-banner notice-banner--inbox" href={inbox.href}>{inbox.count === 1 ? "1 movimentação do banco esperando revisão" : `${inbox.count} movimentações do banco esperando revisão`} · Revisar</Link> : null}
      {isClosed ? <div className="notice-banner notice-banner--closed"><LockIcon />Este mês está fechado. Os dados ficam disponíveis para consulta.</div> : null}
      {view === "monthly" ? <><MonthlyOverview summary={summary} categories={visibleCategories} /><CreditPurchases entries={creditEntries} invoicesHref={`${monthHref}?visao=resumo#cartoes`} /><Link prefetch={true} className="monthly-activity-link" href={`${monthHref}?visao=atividade`}><DocumentIcon /><span>Ver movimentações do mês</span></Link></> : null}
      {legacyView === "summary" && analytics ? <SummaryOverview summary={summary} analytics={analytics} creditCards={creditCards} settingsHref={`${monthHref}?visao=ajustes#cartoes`} monthLabel={month?.label} statements={statements} month={month} paymentAction={actions?.setCreditStatementPaid} /> : null}
      {view === "activity" ? <EntryTimeline entries={entries} canEdit={!isClosed} deleteAction={!isClosed ? actions?.deleteEntry : undefined} newEntryHref={newEntryHref} /> : null}
      {view === "settings" && month ? <><VisualPreference current="classic" /><SettingsPanel month={month} categories={visibleCategories} methods={methods.filter((method) => method.active !== false || method.amount !== "R$ 0,00")} creditCards={creditCards} statements={statements} actions={actions} globalCategoriesHref={globalCategoriesHref} invitationsHref={invitationsHref} exportHref={exportHref} importHref={importHref} inboxHref={inbox?.href} /></> : null}
      <footer className="finance-footer">{householdName}</footer>
    </div></main>
    </div>
    {month && current ? <MobileNavigation month={month} currentMonth={current} view={legacyView} /> : null}
  </div>;
}
