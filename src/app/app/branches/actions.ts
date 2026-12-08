"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/session";
import { audit } from "@/lib/audit";
import type { FormState } from "@/components/ui";

const schema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,8}$/, "Code: 2-8 letters or digits, e.g. IKJ."),
  name: z.string().trim().min(2, "Enter the branch name.").max(80),
  address: z.string().trim().max(200),
  phone: z.string().trim().max(30),
  isWarehouse: z.boolean(),
  isActive: z.boolean(),
});
const read = (fd: FormData) =>
  schema.safeParse({
    code: String(fd.get("code") ?? ""),
    name: String(fd.get("name") ?? ""),
    address: String(fd.get("address") ?? ""),
    phone: String(fd.get("phone") ?? ""),
    isWarehouse: fd.get("isWarehouse") === "on",
    isActive: fd.get("isActive") !== "off",
  });

export async function saveBranch(id: string | null, _prev: FormState | undefined, fd: FormData): Promise<FormState> {
  const ctx = await requirePermission("branches.manage");
  const p = read(fd);
  if (!p.success) return { error: p.error.issues[0]?.message };
  const d = { ...p.data, address: p.data.address || null, phone: p.data.phone || null };
  const clash = await ctx.db.branch.findFirst({ where: { code: d.code, ...(id ? { NOT: { id } } : {}) }, select: { id: true } });
  if (clash) return { error: `Code ${d.code} is already used.` };
  if (id) {
    const b = await ctx.db.branch.update({ where: { id }, data: d });
    await audit(ctx.tenant.id, ctx.user.name, "edited", "branch", b.id, `${b.code} ${b.name}`);
  } else {
    const b = await ctx.db.branch.create({ data: { ...d, tenantId: ctx.tenant.id } });
    await audit(ctx.tenant.id, ctx.user.name, "created", "branch", b.id, `${b.code} ${b.name}`);
  }
  revalidatePath("/app/branches");
  return { ok: "Saved." };
}
