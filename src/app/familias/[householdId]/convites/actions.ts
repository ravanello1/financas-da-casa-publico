"use server";
import { revalidatePath } from "next/cache";
import { createHouseholdInvite } from "@/lib/auth/invitations";
import { InviteCreationError } from "@/lib/auth/errors";
import { requirePageAccess } from "@/lib/auth/page-access";

export type InviteState = { error?: string; token?: string; email?: string; expiresAt?: string };

export async function createInviteAction(householdId: string, _previous: InviteState, data: FormData): Promise<InviteState> {
  await requirePageAccess(householdId, ["OWNER"]);
  const email = data.get("email");
  if (typeof email !== "string") return { error: "Informe um e-mail válido." };
  try {
    // Invitation UI grants editing only; ownership is not silently delegated.
    const invite = await createHouseholdInvite(householdId, email, "EDITOR");
    revalidatePath(`/familias/${householdId}/convites`);
    return { token: invite.token, email: invite.emailNormalized, expiresAt: invite.expiresAt.toISOString() };
  } catch (error) {
    if (error instanceof InviteCreationError) return { error: error.message };
    throw error;
  }
}
