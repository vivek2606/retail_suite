import { cache } from "react";
import { redirect, notFound } from "next/navigation";
import { auth } from "@/auth";
import { platformDb, tenantDb, type TenantDb } from "./db";
import { isModuleKey, type ModuleKey } from "./modules";
import { PERMISSIONS } from "./permissions";
import { readSettings, type Settings } from "./settings";

// Who is signed in, and what they may see. Every page and action starts
// with one of these.

type RawSession = { uid?: string; kind?: "platform" | "tenant"; tenantId?: string | null } | null;

export type PlatformContext = { admin: { id: string; name: string; email: string } };

export const requirePlatformAdmin = cache(async (): Promise<PlatformContext> => {
  const s = (await auth()) as RawSession;
  if (s?.kind !== "platform" || !s.uid) redirect("/platform/login");
  const admin = await platformDb.platformAdmin.findUnique({ where: { id: s.uid }, select: { id: true, name: true, email: true, isActive: true } });
  if (!admin?.isActive) redirect("/platform/login");
  return { admin };
});

export type TenantContext = {
  db: TenantDb;
  tenant: { id: string; name: string; slug: string; appName: string; primaryColor: string; logoUrl: string | null };
  settings: Settings;
  user: { id: string; name: string; email: string; roleName: string; isOwner: boolean; allBranches: boolean; branchIds: string[] };
  modules: Set<ModuleKey>;
  permissions: Set<string>;
  can: (permission: string) => boolean;
  has: (module: ModuleKey) => boolean;
};

export const requireTenantUser = cache(async (): Promise<TenantContext> => {
  const s = (await auth()) as RawSession;
  if (s?.kind !== "tenant" || !s.uid || !s.tenantId) redirect("/login");
  const db = tenantDb(s.tenantId);
  const [tenant, user, mods] = await Promise.all([
    db.tenant.findUnique({ where: { id: s.tenantId } }),
    db.user.findUnique({ where: { id: s.uid }, include: { role: true, branches: { select: { branchId: true } } } }),
    db.tenantModule.findMany({ where: { enabled: true }, select: { module: true } }),
  ]);
  if (!tenant || tenant.status !== "ACTIVE" || !user || !user.isActive) redirect("/login?ended=1");
  const modules = new Set<ModuleKey>(["core", ...mods.map((m) => m.module).filter(isModuleKey)]);
  // A role's permissions count only for modules the client has.
  const allowed = new Set(PERMISSIONS.filter((p) => modules.has(p.module)).map((p) => p.key));
  const permissions = new Set(user.role.isOwner ? allowed : user.role.permissions.filter((p) => allowed.has(p)));
  return {
    db,
    tenant: { id: tenant.id, name: tenant.name, slug: tenant.slug, appName: tenant.appName, primaryColor: tenant.primaryColor, logoUrl: tenant.logoUrl },
    settings: readSettings(tenant.settings),
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      roleName: user.role.name,
      isOwner: user.role.isOwner,
      allBranches: user.allBranches,
      branchIds: user.branches.map((b) => b.branchId),
    },
    modules,
    permissions,
    can: (p) => permissions.has(p),
    has: (m) => modules.has(m),
  };
});

// A page or action that needs a permission (and so its module).
export async function requirePermission(permission: string): Promise<TenantContext> {
  const ctx = await requireTenantUser();
  if (!ctx.can(permission)) notFound();
  return ctx;
}

export async function requireModule(module: ModuleKey): Promise<TenantContext> {
  const ctx = await requireTenantUser();
  if (!ctx.has(module)) notFound();
  return ctx;
}
