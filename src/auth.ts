import NextAuth from "next-auth";
import Google from "next-auth/providers/google";

import { verifiedGoogleIdentity } from "@/lib/auth/invite-policy";

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [Google({ checks: ["pkce", "state", "nonce"] })],
  pages: { signIn: "/entrar", error: "/entrar" },
  session: { strategy: "jwt", maxAge: 12 * 60 * 60 },
  callbacks: {
    signIn({ account, profile }) {
      const identity = verifiedGoogleIdentity(profile);
      return (
        account?.provider === "google" &&
        identity !== null &&
        account.providerAccountId === identity.googleSubject
      );
    },
    jwt({ token, account, profile }) {
      if (account?.provider === "google") {
        const identity = verifiedGoogleIdentity(profile);
        if (!identity || account.providerAccountId !== identity.googleSubject) return null;
        token.googleSubject = identity.googleSubject;
        token.verifiedEmail = identity.email;
      }
      return token;
    },
    session({ session, token }) {
      if (session.user) {
        const googleSubject =
          typeof token.googleSubject === "string" ? token.googleSubject : undefined;
        const verifiedEmail =
          typeof token.verifiedEmail === "string" ? token.verifiedEmail : undefined;
        session.user.googleSubject = googleSubject;
        session.user.verifiedEmail = verifiedEmail;
        if (verifiedEmail) session.user.email = verifiedEmail;
      }
      return session;
    },
  },
});
