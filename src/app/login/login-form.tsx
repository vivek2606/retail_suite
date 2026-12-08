"use client";

import { useActionState } from "react";
import { tenantLogin } from "./actions";
import { btnPrimary, Field, FormMessage, inputCls, type FormState } from "@/components/ui";

export function LoginForm({ workspace }: { workspace: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(tenantLogin, {});
  return (
    <form action={action} className="space-y-4">
      <Field label="Workspace" help="Your company's short name, e.g. kingsway">
        <input name="workspace" defaultValue={workspace} required autoCapitalize="none" autoCorrect="off" className={inputCls} />
      </Field>
      <Field label="Email">
        <input name="email" type="email" required autoComplete="username" className={inputCls} />
      </Field>
      <Field label="Password">
        <input name="password" type="password" required autoComplete="current-password" className={inputCls} />
      </Field>
      <FormMessage state={state} />
      <button type="submit" disabled={pending} className={`${btnPrimary} w-full`}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
