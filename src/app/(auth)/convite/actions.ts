"use server";

import { redirect } from "next/navigation";

import {
  AuthenticationRequiredError,
  InvalidInviteError,
} from "@/lib/auth/errors";
import { acceptHouseholdInvite } from "@/lib/auth/invitations";

export async function acceptInviteAction(formData: FormData): Promise<void> {
  const token = formData.get("token");
  if (typeof token !== "string") redirect("/convite?erro=invalido");

  try {
    await acceptHouseholdInvite(token);
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) redirect("/entrar");
    if (error instanceof InvalidInviteError) redirect("/convite?erro=invalido");
    throw error;
  }

  redirect("/");
}
