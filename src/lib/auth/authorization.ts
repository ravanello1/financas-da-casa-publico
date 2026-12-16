import "server-only";

import type { HouseholdRole } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import {
  AuthenticationRequiredError,
  HouseholdAccessDeniedError,
} from "@/lib/auth/errors";
import { getGoogleIdentity } from "@/lib/auth/identity";

export type AuthorizedHouseholdContext = Readonly<{
  householdId: string;
  userId: string;
  role: HouseholdRole;
  householdName: string;
}>;

export type AccessibleHousehold = Readonly<{
  householdId: string;
  name: string;
  role: HouseholdRole;
}>;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function listAccessibleHouseholds(): Promise<AccessibleHousehold[]> {
  const identity = await getGoogleIdentity();
  if (!identity) throw new AuthenticationRequiredError();

  const user = await prisma.user.findUnique({
    where: { googleSubject: identity.googleSubject },
    select: { id: true },
  });
  if (!user) return [];

  const memberships = await prisma.householdMember.findMany({
    where: { userId: user.id },
    select: {
      householdId: true,
      role: true,
      household: { select: { name: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  return memberships.map((membership) => ({
    householdId: membership.householdId,
    name: membership.household.name,
    role: membership.role,
  }));
}

export async function requireHouseholdAccess(
  householdId: string,
  allowedRoles: readonly HouseholdRole[] = ["OWNER", "EDITOR"],
): Promise<AuthorizedHouseholdContext> {
  const identity = await getGoogleIdentity();
  if (!identity) throw new AuthenticationRequiredError();
  if (!UUID_PATTERN.test(householdId)) throw new HouseholdAccessDeniedError();

  const user = await prisma.user.findUnique({
    where: { googleSubject: identity.googleSubject },
    select: { id: true },
  });
  if (!user) throw new HouseholdAccessDeniedError();

  const membership = await prisma.householdMember.findUnique({
    where: { householdId_userId: { householdId, userId: user.id } },
    select: { role: true, household: { select: { name: true } } },
  });
  if (!membership || !allowedRoles.includes(membership.role)) {
    throw new HouseholdAccessDeniedError();
  }

  return { householdId, userId: user.id, role: membership.role, householdName: membership.household.name };
}
