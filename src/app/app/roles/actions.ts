"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/session";
import { PERMISSIONS } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import type { FormState } from "@/components/ui";

export async function saveRole(id: string | null, _prev: FormState | undefined, fd: FormData): Promise<FormState> {
  const ctx = await requirePermission("roles.manage");
  const name = String(fd.get("name") ?? "").trim();
  if (name.length < 2 || name.length > 60) return { error: "Enter the role's name." };
  // Only permissions of modules the client has; any others the role held
  // (from a module switched off) are kept for when it comes back.
  const usable = new Set(PERMISSIONS.filter((p) => ctx.has(p.module)).map((p) => p.key));
  const picked = fd.getAll("permissions").map(String).filter((p) => usable.has(p));
  if (await ctx.db.role.findFirst({ where: { name, ...(id ? { NOT: { id } } : {}) }, select: { id: true } })) return { error: "Another role has this name." };
  if (id) {
    const role = await ctx.db.role.findUniqueOrThrow({ where: { id } });
    if (role.isOwner) return { error: "The Owner role always has every permission." };
    const kept = role.permissions.filter((p) => !usable.has(p));
    await ctx.db.role.update({ where: { id }, data: { name, permissions: [...kept, ...picked] } });
    await audit(ctx.tenant.id, ctx.user.name, "edited", "role", id, `${name}: ${picked.length} permissions`);
  } else {
    const r = await ctx.db.role.create({ data: { tenantId: ctx.tenant.id, name, permissions: picked } });
    await audit(ctx.tenant.id, ctx.user.name, "created", "role", r.id, name);
  }
  revalidatePath("/app/roles");
  return { ok: "Saved." };
}

export async function deleteRole(id: string): Promise<{ error?: string }> {
  const ctx = await requirePermission("roles.manage");
  const role = await ctx.db.role.findUnique({ where: { id }, include: { _count: { select: { users: true } } } });
  if (!role) return {};
  if (role.isOwner) return { error: "The Owner role can't be deleted." };
  if (role._count.users) return { error: `${role._count.users} user(s) have this role - give them another role first.` };
  await ctx.db.role.delete({ where: { id } });
  await audit(ctx.tenant.id, ctx.user.name, "deleted", "role", id, role.name);
  revalidatePath("/app/roles");
  return {};
}
