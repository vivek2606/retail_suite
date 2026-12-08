"use client";

import { useActionState, useTransition, useState } from "react";
import { deleteRole, saveRole } from "./actions";
import { btnDanger, btnPrimary, Field, FormMessage, inputCls, type FormState } from "@/components/ui";

type Group = { group: string; items: { key: string; label: string }[] };

export function RoleForm({ role, groups }: { role?: { id: string; name: string; permissions: string[]; isOwner: boolean }; groups: Group[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveRole.bind(null, role?.id ?? null), {});
  const [delPending, start] = useTransition();
  const [delError, setDelError] = useState<string | null>(null);
  const owner = role?.isOwner;
  return (
    <form action={action} className="space-y-4">
      <div className="max-w-sm">
        <Field label="Role name">
          <input name="name" defaultValue={role?.name} required disabled={owner} className={inputCls} />
        </Field>
      </div>
      {owner ? (
        <p className="text-sm text-slate-500">The owner can do everything, in every module the business has.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {groups.map((g) => (
            <fieldset key={g.group} className="rounded-lg border border-slate-200 p-3">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{g.group}</legend>
              {g.items.map((p) => (
                <label key={p.key} className="flex items-center gap-2 py-1 text-sm">
                  <input type="checkbox" name="permissions" value={p.key} defaultChecked={role?.permissions.includes(p.key)} /> {p.label}
                </label>
              ))}
            </fieldset>
          ))}
        </div>
      )}
      {!owner && (
        <div className="flex flex-wrap items-center gap-3">
          <button disabled={pending} className={btnPrimary}>
            {pending ? "Saving…" : role ? "Save" : "Add role"}
          </button>
          {role && (
            <button
              type="button"
              disabled={delPending}
              className={btnDanger}
              onClick={() => {
                if (!confirm(`Delete the role ${role.name}?`)) return;
                start(async () => setDelError((await deleteRole(role.id)).error ?? null));
              }}
            >
              Delete role
            </button>
          )}
          <FormMessage state={delError ? { error: delError } : state} />
        </div>
      )}
    </form>
  );
}
