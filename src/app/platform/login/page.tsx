"use client";

import { useActionState } from "react";
import { platformLogin } from "./actions";
import { btnPrimary, Field, FormMessage, inputCls, type FormState } from "@/components/ui";

export default function PlatformLoginPage() {
  const [state, action, pending] = useActionState<FormState, FormData>(platformLogin, {});
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-900 px-4">
      <form action={action} className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-6 shadow-2xl">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Control panel</h1>
          <p className="text-sm text-slate-500">For the Retail Suite provider only.</p>
        </div>
        <Field label="Email">
          <input name="email" type="email" required className={inputCls} />
        </Field>
        <Field label="Password">
          <input name="password" type="password" required className={inputCls} />
        </Field>
        <FormMessage state={state} />
        <button type="submit" disabled={pending} className={`${btnPrimary} w-full`}>
          {pending ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}
