"use client";

import { useActionState, useState } from "react";
import { saveUser } from "./actions";
import { btnPrimary, Field, FormMessage, inputCls, type FormState } from "@/components/ui";

type U = { id: string; name: string; email: string; phone: string | null; roleId: string; allBranches: boolean; isActive: boolean; branchIds: string[] };

export function UserForm({ user, roles, branches }: { user?: U; roles: { id: string; name: string }[]; branches: { id: string; label: string }[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveUser.bind(null, user?.id ?? null), {});
  const [all, setAll] = useState(user?.allBranches ?? true);
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="Name">
          <input name="name" defaultValue={user?.name} required className={inputCls} />
        </Field>
        <Field label="Email (sign-in)">
          <input name="email" type="email" defaultValue={user?.email} required className={inputCls} />
        </Field>
        <Field label="Phone">
          <input name="phone" defaultValue={user?.phone ?? ""} className={inputCls} />
        </Field>
        <Field label="Role">
          <select name="roleId" defaultValue={user?.roleId ?? roles.find((r) => r.name === "Cashier")?.id} className={inputCls}>
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={user ? "New password (blank = keep)" : "Password"}>
          <input name="password" minLength={8} required={!user} className={inputCls} />
        </Field>
        {user && (
          <Field label="Status">
            <select name="isActive" defaultValue={user.isActive ? "on" : "off"} className={inputCls}>
              <option value="on">Active</option>
              <option value="off">Inactive (can&apos;t sign in)</option>
            </select>
          </Field>
        )}
      </div>
      <div>
        <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
          <input type="checkbox" name="allBranches" checked={all} onChange={(e) => setAll(e.target.checked)} /> All branches
        </label>
        {!all && (
          <div className="mt-2 flex flex-wrap gap-2">
            {branches.map((b) => (
              <label key={b.id} className="flex items-center gap-1.5 rounded-full border border-slate-300 px-3 py-1 text-sm has-[:checked]:border-indigo-500 has-[:checked]:bg-indigo-50">
                <input type="checkbox" name="branchIds" value={b.id} defaultChecked={user?.branchIds.includes(b.id)} /> {b.label}
              </label>
            ))}
          </div>
        )}
      </div>
      <div className="flex items-center gap-3">
        <button disabled={pending} className={btnPrimary}>
          {pending ? "Saving…" : user ? "Save" : "Add user"}
        </button>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
