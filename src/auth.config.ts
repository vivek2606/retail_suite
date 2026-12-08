import type { NextAuthConfig } from "next-auth";

// The login parts that don't touch the database - shared by src/auth.ts
// and the proxy (which only reads the session cookie).
export type SessionKind = "platform" | "tenant";

export const authConfig = {
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  providers: [],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        const u = user as { id: string; kind: SessionKind; tenantId?: string | null };
        token.uid = u.id;
        token.kind = u.kind;
        token.tenantId = u.tenantId ?? null;
      }
      return token;
    },
    async session({ session, token }) {
      const s = session as typeof session & { uid: string; kind: SessionKind; tenantId: string | null };
      s.uid = token.uid as string;
      s.kind = token.kind as SessionKind;
      s.tenantId = (token.tenantId as string | null) ?? null;
      return s;
    },
  },
} satisfies NextAuthConfig;
