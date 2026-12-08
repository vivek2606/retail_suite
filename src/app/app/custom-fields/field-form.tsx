"use client";

import { useActionState, useState } from "react";
import { addCustomField } from "./actions";
import { btnPrimary, Field, FormMessage, inputCls, type FormState } from "@/components/ui";

export const ENTITY_LABEL: Record<string, string> = { ITEM: "Items", CUSTOMER: "Customers", SALE: "Sales", EMPLOYEE: "Employees", SUPPLIER: "Suppliers" };
export const TYPE_LABEL: Record<string, string> = { TEXT: "Text", NUMBER: "Number", DATE: "Date", YESNO: "Yes / no", CHOICE: "Choice from a list" };

export function FieldForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(addCustomField, {});
  const [type, setType] = useState("TEXT");
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-5 sm:items-end">
      <Field label="On">
        <select name="entity" className={inputCls}>
          {Object.entries(ENTITY_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Label">
        <input name="label" required placeholder="e.g. IMEI 2" className={inputCls} />
      </Field>
      <Field label="Type">
        <select name="type" value={type} onChange={(e) => setType(e.target.value)} className={inputCls}>
          {Object.entries(TYPE_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </Field>
      {type === "CHOICE" ? (
        <Field label="Options (comma separated)">
          <input name="options" placeholder="Black, White, Silver" className={inputCls} />
        </Field>
      ) : (
        <label className="flex items-center gap-2 pb-2 text-sm">
          <input type="checkbox" name="required" /> Required
        </label>
      )}
      <div className="flex items-center gap-3">
        <button disabled={pending} className={btnPrimary}>
          Add field
        </button>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
