import "server-only";
import { notFound, redirect } from "next/navigation";
import type { HouseholdRole } from "@prisma/client";
import { requireHouseholdAccess } from "./authorization";
import { AuthenticationRequiredError, HouseholdAccessDeniedError } from "./errors";

export async function requirePageAccess(householdId: string, roles?: readonly HouseholdRole[]) {
  try {
    return await requireHouseholdAccess(householdId, roles);
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) redirect("/entrar");
    if (error instanceof HouseholdAccessDeniedError) notFound();
    throw error;
  }
}
