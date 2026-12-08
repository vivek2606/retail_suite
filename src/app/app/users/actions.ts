"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/session";
import { tenantTx } from "@/lib/db";
import { audit } from "@/lib/audit";
import type { FormState } from "@/components/ui";

const schema = z.object({
  name: z.string().trim().min(2, "Enter the name.").max(120),
  email: z.email("Enter a valid email.").transform((e) => e.toLowerCase()),
  phone: z.string().trim().max(30),
  roleId: z.string().min(1, "Pick a role."),
  allBranches: z.boolean(),
  branchIds: z.array(z.string()),
  isActive: z.boolean(),
  password: z.string(),
});

export async function saveUser(id: string | null, _prev: FormState | undefined, fd: FormData): Promise<FormState> {
  const ctx = await requirePermission("users.manage");
  const p = schema.safeParse({
    name: String(fd.get("name") ?? ""),
    email: String(fd.get("email") ?? ""),
    phone: String(fd.get("phone") ?? ""),
    roleId: String(fd.get("roleId") ?? ""),
    allBranches: fd.get("allBranches") === "on",
    branchIds: fd.getAll("branchIds").map(String),
    isActive: fd.get("isActive") !== "off",
    password: String(fd.get("password") ?? ""),
  });
  if (!p.success) return { error: p.error.issues[0]?.message };
  const d = p.data;
  if (!id && d.password.length < 8) return { error: "Password: at least 8 characters." };
  if (id && d.password && d.password.length < 8) return { error: "New password: at least 8 characters." };
  if (!d.allBranches && d.branchIds.length === 0) return { error: "Pick the user's branches, or tick All branches." };
  const role = await ctx.db.role.findUnique({ where: { id: d.roleId } });
  if (!role) return { error: "Pick a role." };
  if (await ctx.db.user.findFirst({ where: { email: d.email, ...(id ? { NOT: { id } } : {}) }, select: { id: true } })) return { error: "Another user has this email." };

  // Never leave the business without an active owner.
  if (id) {
    const before = await ctx.db.user.findUniqueOrThrow({ where: { id }, include: { role: true } });
    const losingOwner = before.role.isOwner && before.isActive && (!role.isOwner || !d.isActive);
    if (losingOwner && (await ctx.db.user.count({ where: { isActive: true, role: { isOwner: true } } })) <= 1) return { error: "This is the only active owner - add another owner first." };
    if (id === ctx.user.id && !d.isActive) return { error: "You can't deactivate yourself." };
  }
  const branches = await ctx.db.branch.findMany({ where: { id: { in: d.branchIds } }, select: { id: true } });
  const passwordHash = d.password ? await bcrypt.hash(d.password, 10) : undefined;

  const userId = await tenantTx(ctx.tenant.id, async (tx) => {
    const data = { name: d.name, email: d.email, phone: d.phone || null, roleId: role.id, allBranches: d.allBranches, isActive: d.isActive, ...(passwordHash ? { passwordHash } : {}) };
    const u = id
      ? await tx.user.update({ where: { id }, data })
      : await tx.user.create({ data: { ...data, tenantId: ctx.tenant.id, passwordHash: passwordHash! } });
    await tx.userBranch.deleteMany({ where: { userId: u.id } });
    if (!d.allBranches) await tx.userBranch.createMany({ data: branches.map((b) => ({ tenantId: ctx.tenant.id, userId: u.id, branchId: b.id })) });
    return u.id;
  });
  await audit(ctx.tenant.id, ctx.user.name, id ? "edited" : "created", "user", userId, `${d.name} (${role.name})${d.password && id ? ", password changed" : ""}`);
  revalidatePath("/app/users");
  return { ok: "Saved." };
}
