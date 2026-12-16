import { createHash } from "node:crypto";

export type GoogleIdentity = Readonly<{
  googleSubject: string;
  email: string;
  emailNormalized: string;
}>;

type GoogleProfile = {
  sub?: unknown;
  email?: unknown;
  email_verified?: unknown;
};

const INVITE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,256}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizeInviteEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim();
  if (email.length === 0 || email.length > 320 || !EMAIL_PATTERN.test(email)) {
    return null;
  }
  return normalizeEmail(email);
}

export function verifiedGoogleIdentity(profile: unknown): GoogleIdentity | null {
  if (!profile || typeof profile !== "object") return null;

  const candidate = profile as GoogleProfile;
  if (
    candidate.email_verified !== true ||
    typeof candidate.sub !== "string" ||
    candidate.sub.length === 0 ||
    candidate.sub.length > 255 ||
    typeof candidate.email !== "string"
  ) {
    return null;
  }

  const email = candidate.email.trim();
  const emailNormalized = normalizeInviteEmail(email);
  if (!emailNormalized) return null;

  return {
    googleSubject: candidate.sub,
    email,
    emailNormalized,
  };
}

export function hashInviteToken(token: string): string | null {
  if (!INVITE_TOKEN_PATTERN.test(token)) return null;
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function inviteMatchesIdentity(
  invite: { emailNormalized: string; acceptedAt: Date | null; expiresAt: Date },
  identity: GoogleIdentity,
  now: Date,
): boolean {
  return (
    invite.emailNormalized === identity.emailNormalized &&
    invite.acceptedAt === null &&
    invite.expiresAt.getTime() > now.getTime()
  );
}
