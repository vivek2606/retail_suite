import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { platformDb } from "@/lib/db";
import { authConfig } from "./auth.config";

// Two kinds of login: a client's staff (workspace + email + password) and
// the provider's platform admins (email + password).
export const { handlers, signIn, signOut, auth } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      id: "tenant",
      credentials: { workspace: {}, email: {}, password: {} },
      authorize: async (c) => {
        const workspace = String(c?.workspace ?? "").trim().toLowerCase();
        const email = String(c?.email ?? "").trim().toLowerCase();
        const password = String(c?.password ?? "");
        if (!workspace || !email || !password) return null;
        const tenant = await platformDb.tenant.findUnique({ where: { slug: workspace }, select: { id: true, status: true } });
        if (!tenant || tenant.status !== "ACTIVE") return null;
        const user = await platformDb.user.findUnique({ where: { tenantId_email: { tenantId: tenant.id, email } } });
        if (!user || !user.isActive || !(await bcrypt.compare(password, user.passwordHash))) return null;
        return { id: user.id, name: user.name, email: user.email, kind: "tenant", tenantId: tenant.id };
      },
    }),
    Credentials({
      id: "platform",
      credentials: { email: {}, password: {} },
      authorize: async (c) => {
        const email = String(c?.email ?? "").trim().toLowerCase();
        const password = String(c?.password ?? "");
        if (!email || !password) return null;
        const admin = await platformDb.platformAdmin.findUnique({ where: { email } });
        if (!admin || !admin.isActive || !(await bcrypt.compare(password, admin.passwordHash))) return null;
        return { id: admin.id, name: admin.name, email: admin.email, kind: "platform", tenantId: null };
      },
    }),
  ],
});
