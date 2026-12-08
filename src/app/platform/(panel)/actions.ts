"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { platformDb, platformTx } from "@/lib/db";
import { createTenant } from "@/lib/provision";
import { dependents, isModuleKey, MODULE_BY_KEY, withDependencies, type ModuleKey } from "@/lib/modules";
import { requirePlatformAdmin } from "@/lib/session";
import type { FormState } from "@/components/ui";

const actor = (name: string) => `Platform: ${name}`;

export async function createTenantAction(_prev: FormState | undefined, fd: FormData): Promise<FormState> {
  const { admin } = await requirePlatformAdmin();
  let id: string;
  try {
    const t = await createTenant(
      {
        name: String(fd.get("name") ?? ""),
        slug: String(fd.get("slug") ?? ""),
        appName: String(fd.get("appName") ?? "") || undefined,
        primaryColor: String(fd.get("primaryColor") ?? "#4f46e5"),
        plan: String(fd.get("plan") ?? "") || undefined,
        modules: fd.getAll("modules").map(String),
        ownerName: String(fd.get("ownerName") ?? ""),
        ownerEmail: String(fd.get("ownerEmail") ?? ""),
        ownerPassword: String(fd.get("ownerPassword") ?? ""),
      },
      actor(admin.name),
    );
    id = t.id;
  } catch (e) {
    if (e instanceof z.ZodError) return { error: e.issues[0]?.message ?? "Please check the form." };
    return { error: e instanceof Error ? e.message : "Could not create the client." };
  }
  revalidatePath("/platform");
  redirect(`/platform/tenants/${id}`);
}

const brandingSchema = z.object({
  name: z.string().trim().min(2).max(120),
  appName: z.string().trim().min(2).max(60),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Pick a colour."),
  logoUrl: z.union([z.literal(""), z.url("Logo: a full web address (https://...).")]),
  plan: z.string().trim().max(60),
  notes: z.string().trim().max(2000),
  status: z.enum(["ACTIVE", "SUSPENDED"]),
});

export async function updateTenantAction(id: string, _prev: FormState | undefined, fd: FormData): Promise<FormState> {
  const { admin } = await requirePlatformAdmin();
  const p = brandingSchema.safeParse(Object.fromEntries(["name", "appName", "primaryColor", "logoUrl", "plan", "notes", "status"].map((k) => [k, String(fd.get(k) ?? "")])));
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Please check the form." };
  const d = p.data;
  await platformTx(async (tx) => {
    const before = await tx.tenant.findUniqueOrThrow({ where: { id } });
    await tx.tenant.update({ where: { id }, data: { ...d, logoUrl: d.logoUrl || null, plan: d.plan || null, notes: d.notes || null } });
    if (before.status !== d.status)
      await tx.auditLog.create({ data: { tenantId: id, actor: actor(admin.name), action: d.status === "ACTIVE" ? "reactivated" : "suspended", entity: "workspace", entityId: id } });
  });
  revalidatePath(`/platform/tenants/${id}`);
  revalidatePath("/platform");
  return { ok: "Saved." };
}

// Switch a module on (with what it needs) or off (refused while another
// module of the client depends on it). Data is kept when a module is off.
export async function setModuleAction(id: string, module: string, on: boolean): Promise<{ error?: string }> {
  const { admin } = await requirePlatformAdmin();
  if (!isModuleKey(module) || module === "core") return { error: "That module can't be changed." };
  return platformTx(async (tx) => {
    const rows = await tx.tenantModule.findMany({ where: { tenantId: id, enabled: true } });
    const enabled = new Set(rows.map((r) => r.module).filter(isModuleKey));
    let changes: ModuleKey[];
    if (on) {
      changes = [...withDependencies([...enabled, module])].filter((m) => !enabled.has(m));
    } else {
      const deps = dependents(module, enabled);
      if (deps.length) return { error: `Switch off ${deps.map((d) => MODULE_BY_KEY.get(d)!.name).join(", ")} first - it needs ${MODULE_BY_KEY.get(module)!.name}.` };
      changes = [module];
    }
    for (const m of changes)
      await tx.tenantModule.upsert({ where: { tenantId_module: { tenantId: id, module: m } }, create: { tenantId: id, module: m, enabled: on }, update: { enabled: on } });
    await tx.auditLog.create({
      data: { tenantId: id, actor: actor(admin.name), action: on ? "module on" : "module off", entity: "module", details: changes.map((m) => MODULE_BY_KEY.get(m)!.name).join(", ") },
    });
    revalidatePath(`/platform/tenants/${id}`);
    return {};
  });
}

export async function resetUserPasswordAction(tenantId: string, _prev: FormState | undefined, fd: FormData): Promise<FormState> {
  const { admin } = await requirePlatformAdmin();
  const userId = String(fd.get("userId") ?? "");
  const password = String(fd.get("password") ?? "");
  if (password.length < 8) return { error: "Password: at least 8 characters." };
  const user = await platformDb.user.findFirst({ where: { id: userId, tenantId }, select: { id: true, name: true } });
  if (!user) return { error: "Pick a user." };
  await platformDb.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(password, 10) } });
  await platformDb.auditLog.create({ data: { tenantId, actor: actor(admin.name), action: "password reset", entity: "user", entityId: user.id, details: user.name } });
  return { ok: `Password reset for ${user.name}.` };
}

// The sales demo: wipe the "demo" client and build it again with fresh
// sample trading (about 20 seconds). Only ever touches the workspace "demo".
export async function rebuildDemoAction(): Promise<FormState> {
  const { admin } = await requirePlatformAdmin();
  const { buildDemo } = await import("@/lib/demo");
  const t = await buildDemo(() => {});
  await platformDb.auditLog.create({ data: { tenantId: t.id, actor: `Platform: ${admin.name}`, action: "rebuilt", entity: "demo", entityId: t.id } });
  redirect(`/platform/tenants/${t.id}`);
}
