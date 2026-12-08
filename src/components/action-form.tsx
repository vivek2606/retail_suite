"use client";

import { useActionState, type ReactNode } from "react";
import { btnPrimary, FormMessage, type FormState } from "./ui";

// A form posting to a server action, with a pending button and the
// action's message. Server pages pass the action in; no per-form client file.
export function ActionForm({
  action,
  submit,
  children,
  className = "space-y-4",
  buttonClass = btnPrimary,
  confirm,
}: {
  action: (prev: FormState | undefined, fd: FormData) => Promise<FormState>;
  submit: string;
  children?: ReactNode;
  className?: string;
  buttonClass?: string;
  confirm?: string;
}) {
  const [state, act, pending] = useActionState<FormState, FormData>(action, {});
  return (
    <form
      action={act}
      className={className}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={pending} className={buttonClass}>
          {pending ? "Working…" : submit}
        </button>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
