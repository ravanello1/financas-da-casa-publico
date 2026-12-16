import { describe, expect, it } from "vitest";

import {
  hashInviteToken,
  inviteMatchesIdentity,
  normalizeInviteEmail,
  verifiedGoogleIdentity,
} from "./invite-policy";

const identity = {
  googleSubject: "google-subject-123",
  email: "pessoa@example.com",
  emailNormalized: "pessoa@example.com",
};

describe("Google verified identity", () => {
  it("accepts a verified Google profile and normalizes only casing and spaces", () => {
    expect(
      verifiedGoogleIdentity({
        sub: identity.googleSubject,
        email: "  Pessoa@Example.com  ",
        email_verified: true,
      }),
    ).toEqual({ ...identity, email: "Pessoa@Example.com" });
  });

  it("rejects unverified, missing, or malformed identity claims", () => {
    expect(
      verifiedGoogleIdentity({
        sub: identity.googleSubject,
        email: identity.email,
        email_verified: false,
      }),
    ).toBeNull();
    expect(verifiedGoogleIdentity({ email: identity.email, email_verified: true })).toBeNull();
    expect(
      verifiedGoogleIdentity({ sub: identity.googleSubject, email: "not-an-email", email_verified: true }),
    ).toBeNull();
  });
});

describe("single-use invite policy", () => {
  const now = new Date("2026-10-01T10:00:00.000Z");
  const invite = {
    emailNormalized: identity.emailNormalized,
    acceptedAt: null,
    expiresAt: new Date("2026-10-01T11:00:00.000Z"),
  };

  it("requires the full exact email, unused invite, and future expiration", () => {
    expect(inviteMatchesIdentity(invite, identity, now)).toBe(true);
    expect(
      inviteMatchesIdentity(invite, { ...identity, emailNormalized: "other@example.com" }, now),
    ).toBe(false);
    expect(inviteMatchesIdentity({ ...invite, acceptedAt: now }, identity, now)).toBe(false);
    expect(inviteMatchesIdentity({ ...invite, expiresAt: now }, identity, now)).toBe(false);
  });

  it("hashes only full-length URL-safe tokens", () => {
    expect(hashInviteToken("A".repeat(32))).toMatch(/^[a-f0-9]{64}$/);
    expect(hashInviteToken("too-short")).toBeNull();
    expect(hashInviteToken(`${"A".repeat(32)} `)).toBeNull();
    expect(hashInviteToken(`${"A".repeat(31)}!`)).toBeNull();
  });

  it("matches only a valid, complete email address", () => {
    expect(normalizeInviteEmail("  Pessoa@Example.com  ")).toBe("pessoa@example.com");
    expect(normalizeInviteEmail("@example.com")).toBeNull();
    expect(normalizeInviteEmail("pessoa@example.com\nevil.test")).toBeNull();
    expect(normalizeInviteEmail("pessoa@example.com".repeat(30))).toBeNull();
  });
});
