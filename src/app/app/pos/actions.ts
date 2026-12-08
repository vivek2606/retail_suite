"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/session";
import { audit } from "@/lib/audit";
import { hashPin, pinOk } from "@/lib/pos/pin";
import type { FormState } from "@/components/ui";

const tillSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,8}$/, "Code: 2-8 letters or digits, e.g. IKJ1. It's printed on receipts."),
  name: z.string().trim().min(2, "Enter a name, e.g. Front counter.").max(60),
  branchId: z.string().min(1, "Pick the branch."),
  isActive: z.boolean(),
});

export async function saveTill(id: string | null, _prev: FormState | undefined, fd: FormData): Promise<FormState> {
  const ctx = await requirePermission("pos.manageTills");
  const p = tillSchema.safeParse({ code: String(fd.get("code") ?? ""), name: String(fd.get("name") ?? ""), branchId: String(fd.get("branchId") ?? ""), isActive: fd.get("isActive") !== "off" });
  if (!p.success) return { error: p.error.issues[0]?.message };
  const d = p.data;
  const branch = await ctx.db.branch.findUnique({ where: { id: d.branchId } });
  if (!branch) return { error: "Pick the branch." };
  if (branch.isWarehouse) return { error: "That branch is a warehouse (no tills)." };
  if (await ctx.db.till.findFirst({ where: { code: d.code, ...(id ? { NOT: { id } } : {}) }, select: { id: true } })) return { error: `Code ${d.code} is already used.` };
  if (id) {
    const before = await ctx.db.till.findUniqueOrThrow({ where: { id } });
    if (before.branchId !== d.branchId && (await ctx.db.tillSession.count({ where: { tillId: id, status: "OPEN" } }))) return { error: "Close the till before moving it to another branch." };
    if (before.code !== d.code && before.lastSeqIssued > 0) return { error: "The code can't change once the till has issued receipts." };
    await ctx.db.till.update({ where: { id }, data: d });
  } else await ctx.db.till.create({ data: { ...d, tenantId: ctx.tenant.id } });
  await audit(ctx.tenant.id, ctx.user.name, id ? "edited" : "created", "till", id, `${d.code} ${d.name}`);
  revalidatePath("/app/pos/tills");
  return { ok: "Saved." };
}

// Free a till from its device (lost or broken phone/PC). Its unused receipt numbers are dropped.
export async function releaseTill(id: string): Promise<void> {
  const ctx = await requirePermission("pos.manageTills");
  const t = await ctx.db.till.findUnique({ where: { id } });
  if (!t?.deviceId) return;
  await ctx.db.till.update({ where: { id }, data: { deviceId: null, deviceName: null, boundAt: null } });
  await audit(ctx.tenant.id, ctx.user.name, "released", "till", id, `${t.code} from ${t.deviceName}`);
  revalidatePath("/app/pos/tills");
}

export async function setApprovalPin(_prev: FormState | undefined, fd: FormData): Promise<FormState> {
  const ctx = await requirePermission("pos.approveDiscount");
  const pin = String(fd.get("pin") ?? "");
  if (pin !== String(fd.get("pin2") ?? "")) return { error: "The two PINs don't match." };
  if (!pinOk(pin)) return { error: "Use 6 digits, not an easy one like 123456 or 111111." };
  const { salt, hash } = hashPin(pin);
  await ctx.db.approvalPin.upsert({ where: { userId: ctx.user.id }, create: { tenantId: ctx.tenant.id, userId: ctx.user.id, salt, hash }, update: { salt, hash } });
  await audit(ctx.tenant.id, ctx.user.name, "set", "approval PIN", ctx.user.id);
  return { ok: "PIN saved. Tills pick it up the next time they connect." };
}
