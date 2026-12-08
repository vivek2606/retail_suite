import type { CustomFieldDef } from "@prisma/client";
import { Field, inputCls } from "./ui";

// Inputs for a client's own fields; read back with readCustomFields().
export function CustomFieldInputs({ defs, values }: { defs: CustomFieldDef[]; values?: unknown }) {
  if (!defs.length) return null;
  const v = (values ?? {}) as Record<string, unknown>;
  return (
    <>
      {defs.map((f) => {
        const name = `cf_${f.key}`;
        const val = v[f.key];
        const label = f.required ? `${f.label} *` : f.label;
        if (f.type === "YESNO")
          return (
            <label key={f.id} className="flex items-center gap-2 pt-6 text-sm">
              <input type="checkbox" name={name} defaultChecked={!!val} /> {f.label}
            </label>
          );
        if (f.type === "CHOICE")
          return (
            <Field key={f.id} label={label}>
              <select name={name} defaultValue={String(val ?? "")} className={inputCls}>
                <option value="">-</option>
                {f.options.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            </Field>
          );
        return (
          <Field key={f.id} label={label}>
            <input name={name} type={f.type === "DATE" ? "date" : "text"} inputMode={f.type === "NUMBER" ? "decimal" : undefined} defaultValue={String(val ?? "")} className={inputCls} />
          </Field>
        );
      })}
    </>
  );
}
