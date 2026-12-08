import type { CustomFieldDef, CustomFieldEntity } from "@prisma/client";
import type { TenantDb } from "./db";

// Reading a client's own extra fields (Custom fields page) from a form.
// Inputs are named cf_<key>; values are stored in the record's `custom` JSON.

export const activeFields = (db: TenantDb, entity: CustomFieldEntity) => db.customFieldDef.findMany({ where: { entity, isActive: true }, orderBy: { sortOrder: "asc" } });

export function readCustomFields(defs: CustomFieldDef[], fd: FormData, previous: unknown = {}): { values: Record<string, unknown>; error?: string } {
  // Hidden fields keep the values they had.
  const values: Record<string, unknown> = { ...((previous as Record<string, unknown>) ?? {}) };
  for (const f of defs) {
    const raw = String(fd.get(`cf_${f.key}`) ?? "").trim();
    if (f.type === "YESNO") {
      values[f.key] = fd.get(`cf_${f.key}`) === "on";
      continue;
    }
    if (!raw) {
      if (f.required) return { values, error: `Enter ${f.label}.` };
      delete values[f.key];
      continue;
    }
    if (f.type === "NUMBER") {
      const n = Number(raw.replace(/,/g, ""));
      if (!Number.isFinite(n)) return { values, error: `${f.label}: enter a number.` };
      values[f.key] = n;
    } else if (f.type === "CHOICE") {
      if (!f.options.includes(raw)) return { values, error: `${f.label}: pick one of the options.` };
      values[f.key] = raw;
    } else values[f.key] = raw.slice(0, 500);
  }
  return { values };
}

export function showCustomValue(f: Pick<CustomFieldDef, "type">, v: unknown): string {
  if (v === undefined || v === null || v === "") return "";
  if (f.type === "YESNO") return v ? "Yes" : "No";
  return String(v);
}
