import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      googleSubject?: string;
      verifiedEmail?: string;
    } & DefaultSession["user"];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    googleSubject?: string;
    verifiedEmail?: string;
  }
}
