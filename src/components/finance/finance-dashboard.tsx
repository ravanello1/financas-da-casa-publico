import { NavigationLink as Link } from "@/components/navigation-link";
import Image from "next/image";
import { formatPeriodDate } from "@/lib/finance/financial-period";
import { currentFinancialMonth } from "@/lib/finance/current-month";
import { EntryTimeline } from "./entry-timeline";
import { CategoryBudget } from "./category-budget";
import { CreditCardOverview } from "./credit-card-overview";
import { CreditPurchases } from "./credit-purchases";
import { CalendarIcon, CreditCardIcon, DocumentIcon, GearIcon, HomeIcon, LockIcon, PlusIcon } from "./icons";
import { MobileHeader, MobileNavigation } from "./mobile-navigation";
import { MonthSwitcher } from "./month-switcher";
import { MonthlyOverview } from "./monthly-overview";
import { SettingsPanel } from "./settings-panel";
import { SummaryOverview } from "./summary-overview";
import { VisualPreference } from "./visual-preference";
import type { SettingsSection } from "./settings-panel";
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
  settingsSection?: SettingsSection;
  monthHref: string;
}

const TITLES: Record<DashboardView, [string, string]> = {
  monthly: ["Visão do mês", ""],
  summary: ["Resumo", ""],
  activity: ["Atividade", ""],
  cards: ["Cartões", ""],
  settings: ["Ajustes", ""],
};

export function FinanceDashboard({ householdName, userName, months, currentMonthId, summary, analytics, entries, creditEntries = [], creditCards, statements = [], categories, methods, actions, newMonthHref, newEntryHref, exportHref, importHref, invitationsHref, globalCategoriesHref, notice, inbox, view = "monthly", settingsSection, monthHref }: FinanceDashboardProps) {
  const month = months.find((item) => item.id === currentMonthId);
  const isClosed = month?.status === "CLOSED";
  const current = currentFinancialMonth(months) ?? month;
  const visibleCategories = categories.filter((category) => category.active || category.actual !== "R$ 0,00");
  const sections = [
    { view: "summary", title: "Resumo", href: `${monthHref}?visao=resumo`, Icon: HomeIcon },
    { view: "monthly", title: "Visão do mês", href: monthHref, Icon: CalendarIcon },
    { view: "activity", title: "Atividade", href: `${monthHref}?visao=atividade`, Icon: DocumentIcon },
    { view: "cards", title: "Cartões", href: `${monthHref}?visao=cartoes`, Icon: CreditCardIcon },
    { view: "settings", title: "Ajustes", href: `${monthHref}?visao=ajustes`, Icon: GearIcon },
  ];

  return <div className={`finance-app finance-app--${view}`}>
    <a className="skip-link" href="#conteudo">Pular para o conteúdo</a>
    <aside className="finance-sidebar" aria-label="Navegação principal">
      <Link prefetch={true} className="finance-brand" href={`${monthHref}?visao=resumo`} aria-label="Início do painel"><span className="finance-brand__symbol"><Image src="/images/cat-header.jpg" width={256} height={256} alt="" /></span><span><strong>casa.</strong><small>finanças em família</small></span></Link>
      <div className="finance-sidebar__group"><span className="finance-sidebar__label">Seu espaço</span><nav aria-label="Seções do painel">
        {sections.map(({ view: section, title, href, Icon }) => <Link prefetch={true} key={section} className={view === section ? "is-active" : undefined} aria-current={view === section ? "page" : undefined} href={href}><Icon />{title}</Link>)}
      </nav></div>
      {!isClosed && newEntryHref ? <Link prefetch={true} className="button button--outline finance-sidebar__add" href={newEntryHref}><PlusIcon />Novo lançamento</Link> : null}
      <div className="finance-sidebar__foot"><span className="finance-sidebar__household-icon"><HomeIcon /></span><span><strong>{householdName}</strong><small>{userName ? `Olá, ${userName}` : "Sua casa"}</small></span></div>
    </aside>
    <div className="finance-app-scroll" key={`${currentMonthId}:${view}`}>
    <MobileHeader householdName={householdName} userName={userName} />
    <main className="finance-main" id="conteudo"><div className="finance-content" id="visao-geral">
      <div className="finance-page-header"><div><div className="finance-page-header__title"><h1>{TITLES[view][0]}</h1><MonthSwitcher months={months} currentMonthId={currentMonthId} view={view} newMonthHref={newMonthHref} /></div>{view === "monthly" && month ? <p>{formatPeriodDate(month.periodStart)} a {formatPeriodDate(month.periodEnd)} · {isClosed ? "mês fechado" : "mês em andamento"}</p> : null}</div><div className="finance-page-header__actions">{!isClosed && newEntryHref ? <Link prefetch={true} className="button button--primary" href={newEntryHref}><PlusIcon />Novo lançamento</Link> : null}</div></div>
      {notice ? <div className="notice-banner" role="status">{notice}</div> : null}
      {inbox?.count ? <Link className="notice-banner notice-banner--inbox" href={inbox.href}>{inbox.count === 1 ? "1 movimentação do banco esperando revisão" : `${inbox.count} movimentações do banco esperando revisão`} · Revisar</Link> : null}
      {isClosed ? <div className="notice-banner notice-banner--closed"><LockIcon />Este mês está fechado. Os dados ficam disponíveis para consulta.</div> : null}
      {view === "monthly" ? <div className="monthly-layout"><div><MonthlyOverview summary={summary} /><CreditPurchases entries={creditEntries} invoicesHref={`${monthHref}?visao=cartoes#faturas`} /></div><div className="monthly-layout__aside"><CategoryBudget title="Saídas por categoria" categories={visibleCategories} canEdit={!isClosed} /><Link prefetch={true} className="monthly-activity-link" href={`${monthHref}?visao=atividade`}><DocumentIcon /><span>Ver movimentações</span></Link></div></div> : null}
      {view === "summary" && analytics ? <SummaryOverview summary={summary} analytics={analytics} creditCards={creditCards} settingsHref={`${monthHref}?visao=ajustes&secao=cartoes`} monthLabel={month?.label} statements={statements} month={month} paymentAction={actions?.setCreditStatementPaid} /> : null}
      {view === "cards" && creditCards ? <CreditCardOverview summary={creditCards} settingsHref={`${monthHref}?visao=ajustes&secao=cartoes`} monthLabel={month?.label} statements={statements} month={month} paymentAction={actions?.setCreditStatementPaid} /> : null}
      {view === "activity" ? <EntryTimeline entries={entries} canEdit={!isClosed} deleteAction={!isClosed ? actions?.deleteEntry : undefined} newEntryHref={newEntryHref} /> : null}
      {view === "settings" && month ? <>{!settingsSection ? <VisualPreference current="new" /> : null}<SettingsPanel section={settingsSection} monthHref={monthHref} newMonthHref={newMonthHref} month={month} categories={visibleCategories} methods={methods.filter((method) => method.active !== false || method.amount !== "R$ 0,00")} creditCards={creditCards} statements={statements} actions={actions} globalCategoriesHref={globalCategoriesHref} invitationsHref={invitationsHref} exportHref={exportHref} importHref={importHref} inboxHref={inbox?.href} /></> : null}
      <footer className="finance-footer">{householdName}</footer>
    </div></main>
    </div>
    {month && current ? <MobileNavigation month={month} currentMonth={current} view={view} /> : null}
  </div>;
}
