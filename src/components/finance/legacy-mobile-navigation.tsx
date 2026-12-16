import { NavigationLink as Link } from "@/components/navigation-link";
import Image from "next/image";
import { CalendarIcon, DocumentIcon, GearIcon, HomeIcon, PlusIcon } from "./icons";
import type { DashboardView, MonthOption } from "./types";

export function LegacyMobileHeader({ householdName, userName }: { householdName: string; userName?: string }) {
  return <header className="mobile-app-header">
    <Image className="mobile-app-header__art" src="/images/cat-header.jpg" width={720} height={256} sizes="(max-width: 1100px) 42vw, 1px" alt="" />
    <span className="mobile-app-avatar"><HomeIcon /></span>
    <div><small>{userName ? `Olá, ${userName}` : "Bem-vindo à sua casa"}</small><strong>{householdName}</strong></div>
  </header>;
}

export function LegacyMobileNavigation({ month, currentMonth, view }: {
  month: MonthOption; currentMonth: MonthOption; view: DashboardView;
}) {
  const href = month.href;
  return <nav className="mobile-navigation" aria-label="Navegação do aplicativo">
      <Link prefetch={true} href={`${href}?visao=resumo`} aria-current={view === "summary" ? "page" : undefined}><HomeIcon /><span>Resumo</span></Link>
      <Link prefetch={true} href={currentMonth.href} aria-current={view === "monthly" && month.id === currentMonth.id ? "page" : undefined} aria-label="Visão do mês atual"><CalendarIcon /><span>Mês</span></Link>
      {month.status === "OPEN" ? <Link prefetch={true} className="mobile-navigation__add" href={`${href}/lancamentos/novo`} aria-label="Adicionar lançamento"><PlusIcon /></Link> : <span className="mobile-navigation__add is-disabled" aria-label="Reabra o mês para adicionar lançamentos" aria-disabled="true"><PlusIcon /></span>}
      <Link prefetch={true} href={`${href}?visao=atividade`} aria-current={view === "activity" ? "page" : undefined}><DocumentIcon /><span>Atividade</span></Link>
      <Link prefetch={true} href={`${href}?visao=ajustes`} aria-current={view === "settings" ? "page" : undefined}><GearIcon /><span>Ajustes</span></Link>
    </nav>;
}
