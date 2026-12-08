"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/session";
import { settingsSchema } from "@/lib/settings";
import { audit } from "@/lib/audit";
import type { FormState } from "@/components/ui";

export async function saveSettings(_prev: FormState | undefined, fd: FormData): Promise<FormState> {
  const ctx = await requirePermission("settings.manage");
  const p = settingsSchema.safeParse({
    currency: String(fd.get("currency") ?? "NGN"),
    vatRatePct: fd.get("vatRatePct"),
    pricesIncludeVat: fd.get("pricesIncludeVat") === "on",
    timezone: String(fd.get("timezone") ?? "Africa/Lagos"),
    financialYearStartMonth: fd.get("financialYearStartMonth"),
    receiptFooter: String(fd.get("receiptFooter") ?? ""),
    maxDiscountPctWithoutApproval: fd.get("maxDiscountPctWithoutApproval"),
  });
  if (!p.success) return { error: p.error.issues[0]?.message };
  await ctx.db.tenant.update({ where: { id: ctx.tenant.id }, data: { settings: p.data } });
  await audit(ctx.tenant.id, ctx.user.name, "edited", "settings", null, `VAT ${p.data.vatRatePct}%${p.data.pricesIncludeVat ? " incl." : " excl."}, discount limit ${p.data.maxDiscountPctWithoutApproval}%`);
  revalidatePath("/app", "layout");
  return { ok: "Saved." };
}
