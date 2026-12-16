import "server-only";
import { cache } from "react";

import { auth } from "@/auth";
import { AuthenticationRequiredError } from "@/lib/auth/errors";
import { normalizeEmail, type GoogleIdentity } from "@/lib/auth/invite-policy";

export const getGoogleIdentity = cache(async (): Promise<GoogleIdentity | null> => {
  if (!process.env.AUTH_SECRET) return null;
  const session = await auth();
  const googleSubject = session?.user?.googleSubject;
  const email = session?.user?.verifiedEmail;

  if (
    typeof googleSubject !== "string" ||
    googleSubject.length === 0 ||
    googleSubject.length > 255 ||
    typeof email !== "string" ||
    email.length === 0 ||
    email.length > 320
  ) {
    return null;
  }

  return {
    googleSubject,
    email,
    emailNormalized: normalizeEmail(email),
  };
});

export async function requireGoogleIdentity(): Promise<GoogleIdentity> {
  const identity = await getGoogleIdentity();
  if (!identity) throw new AuthenticationRequiredError();
  return identity;
}
