import { NavigationLink as Link } from "@/components/navigation-link";
import { notFound, redirect } from "next/navigation";

import { requireHouseholdAccess } from "@/lib/auth/authorization";
import { AuthenticationRequiredError, HouseholdAccessDeniedError } from "@/lib/auth/errors";
import { createMonthAction } from "@/app/actions/finance";
import { MonthForm } from "@/components/finance/forms";

export const dynamic = "force-dynamic";

export default async function NewMonthPage({
  params,
  searchParams,
}: {
  params: Promise<{ householdId: string }>;
  searchParams: Promise<{ erro?: string }>;
}) {
  const { householdId } = await params;
  const { erro } = await searchParams;
  try {
    await requireHouseholdAccess(householdId);
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) redirect("/entrar");
    if (error instanceof HouseholdAccessDeniedError) notFound();
    throw error;
  }

  const currentParts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "numeric",
  }).formatToParts(new Date());
  const year = Number(currentParts.find((part) => part.type === "year")?.value);
  const month = Number(currentParts.find((part) => part.type === "month")?.value);
  const action = createMonthAction.bind(null, householdId);

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="new-month-title">
        <p className="auth-eyebrow">Finanças da família</p>
        <h1 id="new-month-title">Criar mês</h1>
        <p>Escolha o mês de referência e o período que começa com seu salário.</p>
        {erro ? <p role="alert">{erro === "CONFLICT" ? "Este mês já existe. Abra o mês para ajustar seu período." : "Confira o mês e as datas do período e tente novamente."}</p> : null}
        <MonthForm action={action} householdId={householdId} defaultYear={year} defaultMonth={month} />
        <Link href="/" className="text-link">Voltar ao início</Link>
      </section>
    </main>
  );
}
