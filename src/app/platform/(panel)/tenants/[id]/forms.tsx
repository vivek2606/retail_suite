"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { resetUserPasswordAction, setModuleAction, updateTenantAction } from "../../actions";
import { btnPrimary, btnSecondary, Field, FormMessage, inputCls, type FormState } from "@/components/ui";

type T = { id: string; name: string; appName: string; primaryColor: string; logoUrl: string | null; plan: string | null; notes: string | null; status: string };

export function TenantForm({ t }: { t: T }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateTenantAction.bind(null, t.id), {});
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Company name">
          <input name="name" defaultValue={t.name} required className={inputCls} />
        </Field>
        <Field label="App name (white-label)">
          <input name="appName" defaultValue={t.appName} required className={inputCls} />
        </Field>
        <Field label="Brand colour">
          <input name="primaryColor" type="color" defaultValue={t.primaryColor} className="h-10 w-20 rounded-lg border border-slate-300" />
        </Field>
        <Field label="Logo address (optional)" help="https://... (PNG or SVG)">
          <input name="logoUrl" defaultValue={t.logoUrl ?? ""} className={inputCls} />
        </Field>
        <Field label="Plan">
          <input name="plan" defaultValue={t.plan ?? ""} className={inputCls} />
        </Field>
        <Field label="Status" help="Suspended: nobody at this client can sign in; data is kept">
          <select name="status" defaultValue={t.status} className={inputCls}>
            <option value="ACTIVE">Active</option>
            <option value="SUSPENDED">Suspended</option>
          </select>
        </Field>
      </div>
      <Field label="Notes (only you see these)">
        <textarea name="notes" defaultValue={t.notes ?? ""} rows={2} className={inputCls} />
      </Field>
      <div className="flex items-center gap-3">
        <button disabled={pending} className={btnPrimary}>
          {pending ? "Saving…" : "Save"}
        </button>
        <FormMessage state={state} />
      </div>
    </form>
  );
}

export function ModuleToggle({ tenantId, module, on, locked, built }: { tenantId: string; module: string; on: boolean; locked: boolean; built: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="text-right">
      <button
        type="button"
        disabled={locked || pending}
        onClick={() =>
          start(async () => {
            setError(null);
            const res = await setModuleAction(tenantId, module, !on);
            if (res.error) setError(res.error);
            else router.refresh();
          })
        }
        className={`relative inline-flex h-6 w-11 items-center rounded-full transition disabled:opacity-50 ${on ? "bg-indigo-600" : "bg-slate-300"}`}
        aria-pressed={on}
        aria-label={on ? "Switch off" : "Switch on"}
      >
        <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition ${on ? "translate-x-5" : "translate-x-0.5"}`} />
      </button>
      {!built && <div className="mt-1 text-[11px] text-slate-400">being built</div>}
      {error && <div className="mt-1 max-w-56 text-xs text-rose-600">{error}</div>}
    </div>
  );
}

export function ResetPasswordForm({ tenantId, users }: { tenantId: string; users: { id: string; label: string }[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(resetUserPasswordAction.bind(null, tenantId), {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <Field label="User">
        <select name="userId" className={inputCls}>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="New password">
        <input name="password" minLength={8} required className={inputCls} />
      </Field>
      <button disabled={pending} className={btnSecondary}>
        Reset password
      </button>
      <FormMessage state={state} />
    </form>
  );
}
