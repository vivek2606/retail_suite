"use client";

import { useActionState } from "react";
import { createTenantAction } from "../../actions";
import { MODULES } from "@/lib/modules";
import { btnPrimary, Card, Field, FormMessage, inputCls, PageHeader, type FormState } from "@/components/ui";

export default function NewTenantPage() {
  const [state, action, pending] = useActionState<FormState, FormData>(createTenantAction, {});
  return (
    <div>
      <PageHeader title="New client" description="Sets up the workspace, starter roles, a head-office branch and the owner's login." />
      <form action={action} className="mx-auto max-w-3xl space-y-5 p-6">
        <Card className="space-y-4 p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-indigo-700">Business</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Company name">
              <input name="name" required className={inputCls} />
            </Field>
            <Field label="Workspace" help="Staff type this to sign in: lowercase, e.g. kingsway">
              <input name="slug" required pattern="[a-z0-9][a-z0-9-]{1,38}[a-z0-9]" className={inputCls} />
            </Field>
            <Field label="App name (white-label)" help="Shown to their staff; blank = company name">
              <input name="appName" className={inputCls} />
            </Field>
            <Field label="Brand colour">
              <input name="primaryColor" type="color" defaultValue="#4f46e5" className="h-10 w-20 rounded-lg border border-slate-300" />
            </Field>
            <Field label="Plan" help="A label for your records, e.g. Growth">
              <input name="plan" className={inputCls} />
            </Field>
          </div>
        </Card>
        <Card className="space-y-3 p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-indigo-700">Modules</h2>
          <p className="text-xs text-slate-500">Core is always included. What a module needs is added automatically.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {MODULES.filter((m) => m.key !== "core").map((m) => (
              <label key={m.key} className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3 has-[:checked]:border-indigo-400 has-[:checked]:bg-indigo-50/50">
                <input type="checkbox" name="modules" value={m.key} className="mt-1" />
                <span>
                  <span className="block text-sm font-medium text-slate-800">
                    {m.name} {m.addOn && <span className="text-xs font-normal text-slate-500">(add-on)</span>}
                  </span>
                  <span className="block text-xs text-slate-500">{m.description}</span>
                </span>
              </label>
            ))}
          </div>
        </Card>
        <Card className="space-y-4 p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-indigo-700">Owner&apos;s login</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Name">
              <input name="ownerName" required className={inputCls} />
            </Field>
            <Field label="Email">
              <input name="ownerEmail" type="email" required className={inputCls} />
            </Field>
            <Field label="First password" help="At least 8 characters">
              <input name="ownerPassword" type="text" minLength={8} required className={inputCls} />
            </Field>
          </div>
        </Card>
        <div className="flex items-center gap-3">
          <button type="submit" disabled={pending} className={btnPrimary}>
            {pending ? "Setting up…" : "Create client"}
          </button>
          <FormMessage state={state} />
        </div>
      </form>
    </div>
  );
}
