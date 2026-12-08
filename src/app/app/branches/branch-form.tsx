"use client";

import { useActionState } from "react";
import { saveBranch } from "./actions";
import { btnPrimary, Field, FormMessage, inputCls, type FormState } from "@/components/ui";

type B = { id: string; code: string; name: string; address: string | null; phone: string | null; isWarehouse: boolean; isActive: boolean };

export function BranchForm({ branch }: { branch?: B }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveBranch.bind(null, branch?.id ?? null), {});
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-6 sm:items-end">
      <Field label="Code">
        <input name="code" defaultValue={branch?.code} required className={`${inputCls} uppercase`} />
      </Field>
      <div className="sm:col-span-2">
        <Field label="Name">
          <input name="name" defaultValue={branch?.name} required className={inputCls} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Address">
          <input name="address" defaultValue={branch?.address ?? ""} className={inputCls} />
        </Field>
      </div>
      <Field label="Phone">
        <input name="phone" defaultValue={branch?.phone ?? ""} className={inputCls} />
      </Field>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="isWarehouse" defaultChecked={branch?.isWarehouse} /> Warehouse (no tills)
      </label>
      {branch && (
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <select name="isActive" defaultValue={branch.isActive ? "on" : "off"} className={inputCls}>
            <option value="on">Active</option>
            <option value="off">Closed</option>
          </select>
        </label>
      )}
      <div className="flex items-center gap-3 sm:col-span-2">
        <button disabled={pending} className={btnPrimary}>
          {pending ? "Saving…" : branch ? "Save" : "Add branch"}
        </button>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
