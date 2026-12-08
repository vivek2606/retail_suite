"use client";

import { useActionState } from "react";
import { saveSettings } from "./actions";
import type { Settings } from "@/lib/settings";
import { btnPrimary, Field, FormMessage, inputCls, type FormState } from "@/components/ui";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function SettingsForm({ s }: { s: Settings }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveSettings, {});
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Currency">
          <input name="currency" defaultValue={s.currency} className={inputCls} />
        </Field>
        <Field label="VAT rate (%)">
          <input name="vatRatePct" type="number" step="0.01" defaultValue={s.vatRatePct} className={inputCls} />
        </Field>
        <label className="flex items-center gap-2 pt-6 text-sm">
          <input type="checkbox" name="pricesIncludeVat" defaultChecked={s.pricesIncludeVat} /> Selling prices include VAT
        </label>
        <Field label="Time zone">
          <input name="timezone" defaultValue={s.timezone} className={inputCls} />
        </Field>
        <Field label="Financial year starts in">
          <select name="financialYearStartMonth" defaultValue={s.financialYearStartMonth} className={inputCls}>
            {MONTHS.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Discount allowed without approval (%)">
          <input name="maxDiscountPctWithoutApproval" type="number" step="0.5" defaultValue={s.maxDiscountPctWithoutApproval} className={inputCls} />
        </Field>
      </div>
      <Field label="Receipt footer">
        <textarea name="receiptFooter" defaultValue={s.receiptFooter} rows={2} className={inputCls} />
      </Field>
      <div className="flex items-center gap-3">
        <button disabled={pending} className={btnPrimary}>
          {pending ? "Saving…" : "Save settings"}
        </button>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
