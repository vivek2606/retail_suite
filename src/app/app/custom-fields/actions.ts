"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/session";
import { audit } from "@/lib/audit";
import type { FormState } from "@/components/ui";

const ENTITIES = ["ITEM", "CUSTOMER", "SALE", "EMPLOYEE", "SUPPLIER"] as const;
const TYPES = ["TEXT", "NUMBER", "DATE", "YESNO", "CHOICE"] as const;

const schema = z.object({
  entity: z.enum(ENTITIES),
  label: z.string().trim().min(2, "Enter the field's label.").max(60),
  type: z.enum(TYPES),
  options: z.array(z.string().trim().min(1)).max(50),
  required: z.boolean(),
});

const keyOf = (label: string) =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+(.)?/g, (_, c: string | undefined) => (c ? c.toUpperCase() : ""))
    .replace(/^[^a-z]+/, "")
    .slice(0, 40) || "field";

export async function addCustomField(_prev: FormState | undefined, fd: FormData): Promise<FormState> {
  const ctx = await requirePermission("customFields.manage");
  const p = schema.safeParse({
    entity: fd.get("entity"),
    label: String(fd.get("label") ?? ""),
    type: fd.get("type"),
    options: String(fd.get("options") ?? "").split(",").map((s) => s.trim()).filter(Boolean),
    required: fd.get("required") === "on",
  });
  if (!p.success) return { error: p.error.issues[0]?.message };
  const d = p.data;
  if (d.type === "CHOICE" && d.options.length < 2) return { error: "A choice field needs at least two options, separated by commas." };
  const key = keyOf(d.label);
  if (await ctx.db.customFieldDef.findFirst({ where: { entity: d.entity, key }, select: { id: true } })) return { error: "A field with this name already exists here." };
  const count = await ctx.db.customFieldDef.count({ where: { entity: d.entity } });
  const f = await ctx.db.customFieldDef.create({
    data: { tenantId: ctx.tenant.id, entity: d.entity, key, label: d.label, type: d.type, options: d.type === "CHOICE" ? d.options : [], required: d.required, sortOrder: count },
  });
  await audit(ctx.tenant.id, ctx.user.name, "created", "custom field", f.id, `${d.entity.toLowerCase()}: ${d.label}`);
  revalidatePath("/app/custom-fields");
  return { ok: `Added "${d.label}".` };
}

export async function toggleCustomField(id: string): Promise<void> {
  const ctx = await requirePermission("customFields.manage");
  const f = await ctx.db.customFieldDef.findUnique({ where: { id } });
  if (!f) return;
  await ctx.db.customFieldDef.update({ where: { id }, data: { isActive: !f.isActive } });
  await audit(ctx.tenant.id, ctx.user.name, f.isActive ? "hidden" : "shown", "custom field", id, f.label);
  revalidatePath("/app/custom-fields");
}
