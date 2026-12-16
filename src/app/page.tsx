import { redirect } from "next/navigation";

import { getGoogleIdentity } from "@/lib/auth/identity";
import {
  listAccessibleHouseholds,
  requireHouseholdAccess,
} from "@/lib/auth/authorization";
import { listMonths } from "@/server/finance";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const identity = await getGoogleIdentity();
  if (!identity) redirect("/entrar");

  const households = await listAccessibleHouseholds();
  const household = households[0];
  if (!household) redirect("/convite");

  const context = await requireHouseholdAccess(household.householdId);
  const months = await listMonths(context);
  const path = `/familias/${household.householdId}/meses`;

  if (months.length === 0) redirect(`${path}/novo`);

  const latest = [...months].sort((a, b) =>
    b.year === a.year ? b.month - a.month : b.year - a.year,
  )[0];
  redirect(`${path}/${latest.id}`);
}
