import "server-only";

import { randomBytes } from "node:crypto";

import { HouseholdRole, Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { requireHouseholdAccess } from "@/lib/auth/authorization";
import {
  HouseholdAccessDeniedError,
  InvalidInviteError,
  InviteCreationError,
} from "@/lib/auth/errors";
import { requireGoogleIdentity } from "@/lib/auth/identity";
import {
  hashInviteToken,
  inviteMatchesIdentity,
  normalizeInviteEmail,
} from "@/lib/auth/invite-policy";

const INVITE_LIFETIME_MS = 24 * 60 * 60 * 1000;
const MAX_PENDING_INVITES = 10;
const MAX_INVITES_CREATED_PER_DAY = 50;

export type CreatedHouseholdInvite = Readonly<{
  token: string;
  emailNormalized: string;
  role: HouseholdRole;
  expiresAt: Date;
}>;

export type PendingHouseholdInvite = Readonly<{
  id: string;
  emailNormalized: string;
  role: HouseholdRole;
  expiresAt: Date;
}>;

export async function listPendingHouseholdInvites(
  householdId: string,
): Promise<PendingHouseholdInvite[]> {
  await requireHouseholdAccess(householdId, [HouseholdRole.OWNER]);

  return prisma.householdInvite.findMany({
    where: { householdId, acceptedAt: null, expiresAt: { gt: new Date() } },
    select: { id: true, emailNormalized: true, role: true, expiresAt: true },
    orderBy: { expiresAt: "asc" },
    take: MAX_PENDING_INVITES,
  });
}

export async function createHouseholdInvite(
  householdId: string,
  email: string,
  role: HouseholdRole = HouseholdRole.EDITOR,
): Promise<CreatedHouseholdInvite> {
  const context = await requireHouseholdAccess(householdId, [HouseholdRole.OWNER]);
  const emailNormalized = normalizeInviteEmail(email);
  if (!emailNormalized) {
    throw new InviteCreationError("Informe um endereço de e-mail válido.");
  }
  if (role !== HouseholdRole.OWNER && role !== HouseholdRole.EDITOR) {
    throw new InviteCreationError("Papel de acesso inválido.");
  }

  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashInviteToken(token);
  if (!tokenHash) throw new Error("Não foi possível criar o convite.");

  const now = new Date();
  const expiresAt = new Date(now.getTime() + INVITE_LIFETIME_MS);
  const dayAgo = new Date(now.getTime() - INVITE_LIFETIME_MS);

  try {
    await prisma.$transaction(
      async (tx) => {
        // Revocation between page load and submission must take effect.
        const membership = await tx.householdMember.findUnique({
          where: {
            householdId_userId: { householdId, userId: context.userId },
          },
          select: { role: true },
        });
        if (membership?.role !== HouseholdRole.OWNER) {
          throw new HouseholdAccessDeniedError();
        }

        const existingMember = await tx.user.findFirst({
          where: {
            emailNormalized,
            memberships: { some: { householdId } },
          },
          select: { id: true },
        });
        if (existingMember) {
          throw new InviteCreationError("Esse endereço já pertence a um morador desta família.", 409);
        }

        const createdToday = await tx.householdInvite.count({
          where: { householdId, createdAt: { gte: dayAgo } },
        });
        if (createdToday >= MAX_INVITES_CREATED_PER_DAY) {
          throw new InviteCreationError("Limite diário de convites atingido. Tente amanhã.", 429);
        }

        const replaced = await tx.householdInvite.updateMany({
          where: {
            householdId,
            emailNormalized,
            acceptedAt: null,
            expiresAt: { gt: now },
          },
          data: { expiresAt: now },
        });

        const pending = await tx.householdInvite.count({
          where: { householdId, acceptedAt: null, expiresAt: { gt: now } },
        });
        if (pending >= MAX_PENDING_INVITES) {
          throw new InviteCreationError("Há muitos convites pendentes. Aguarde ou use um existente.", 429);
        }

        const invite = await tx.householdInvite.create({
          data: { householdId, emailNormalized, role, tokenHash, expiresAt },
          select: { id: true },
        });

        await tx.auditEvent.create({
          data: {
            householdId,
            actorUserId: context.userId,
            action: "INVITE_CREATED",
            entityType: "HouseholdInvite",
            entityId: invite.id,
            details: { role, replacedPendingInvites: replaced.count },
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      throw new InviteCreationError("Outra alteração ocorreu ao mesmo tempo. Tente novamente.", 409);
    }
    throw error;
  }

  return { token, emailNormalized, role, expiresAt };
}

export async function acceptHouseholdInvite(rawToken: string): Promise<string> {
  const identity = await requireGoogleIdentity();
  const tokenHash = hashInviteToken(rawToken);
  if (!tokenHash) throw new InvalidInviteError();

  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const invite = await tx.householdInvite.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        householdId: true,
        emailNormalized: true,
        role: true,
        acceptedAt: true,
        expiresAt: true,
      },
    });
    if (!invite || !inviteMatchesIdentity(invite, identity, now)) {
      throw new InvalidInviteError();
    }

    const user = await tx.user.upsert({
      where: { googleSubject: identity.googleSubject },
      create: {
        googleSubject: identity.googleSubject,
        email: identity.email,
        emailNormalized: identity.emailNormalized,
      },
      update: {
        email: identity.email,
        emailNormalized: identity.emailNormalized,
      },
      select: { id: true },
    });

    const existingMembership = await tx.householdMember.findUnique({
      where: {
        householdId_userId: { householdId: invite.householdId, userId: user.id },
      },
      select: { householdId: true },
    });
    if (existingMembership) throw new InvalidInviteError();

    const claimed = await tx.householdInvite.updateMany({
      where: { id: invite.id, acceptedAt: null, expiresAt: { gt: now } },
      data: { acceptedAt: now, acceptedByUserId: user.id },
    });
    if (claimed.count !== 1) throw new InvalidInviteError();

    await tx.householdMember.create({
      data: {
        householdId: invite.householdId,
        userId: user.id,
        role: invite.role,
      },
    });

    await tx.auditEvent.create({
      data: {
        householdId: invite.householdId,
        actorUserId: user.id,
        action: "INVITE_ACCEPTED",
        entityType: "HouseholdInvite",
        entityId: invite.id,
        details: { role: invite.role },
      },
    });

    return invite.householdId;
  });
}
