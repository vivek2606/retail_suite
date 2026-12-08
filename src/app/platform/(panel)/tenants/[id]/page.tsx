import { notFound } from "next/navigation";
import { platformDb } from "@/lib/db";
import { requirePlatformAdmin } from "@/lib/session";
import { MODULES } from "@/lib/modules";
import { Badge, Card, PageHeader } from "@/components/ui";
import { ModuleToggle, ResetPasswordForm, TenantForm } from "./forms";
import { ActionForm } from "@/components/action-form";
import { btnSecondary } from "@/components/ui";
import { rebuildDemoAction } from "../../actions";

export default async function TenantPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePlatformAdmin();
  const { id } = await params;
  const t = await platformDb.tenant.findUnique({
    where: { id },
    include: {
      modules: true,
      users: { orderBy: { name: "asc" }, include: { role: { select: { name: true } } } },
      branches: { orderBy: { code: "asc" } },
      auditLogs: { orderBy: { createdAt: "desc" }, take: 15 },
    },
  });
  if (!t) notFound();
  const on = new Set(t.modules.filter((m) => m.enabled).map((m) => m.module));
  return (
    <div>
      <PageHeader
        title={t.name}
        description={
          <>
            Workspace <span className="font-mono">{t.slug}</span> · {t.branches.length} branch{t.branches.length === 1 ? "" : "es"} · {t.users.length} user{t.users.length === 1 ? "" : "s"}{" "}
            {t.status === "ACTIVE" ? <Badge tone="green">Active</Badge> : <Badge tone="rose">Suspended</Badge>}
          </>
        }
      />
      <div className="grid gap-6 p-6 lg:grid-cols-2">
        {t.slug === "demo" && (
          <Card className="p-5 lg:col-span-2">
            <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-indigo-700">Sales demo</h2>
            <p className="mb-3 text-sm text-slate-600">
              Wipes this demo client and builds it again: 4 branches, 10 staff, 19 items and three weeks of trading up to yesterday. Do it before showing a prospect. Takes about 20 seconds.
            </p>
            <ActionForm action={rebuildDemoAction} submit="Rebuild demo" buttonClass={btnSecondary} confirm="Wipe the demo client and build it again?" />
          </Card>
        )}
        <Card className="p-5">
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-indigo-700">Business and branding</h2>
          <TenantForm t={t} />
        </Card>
        <Card className="p-5">
          <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-indigo-700">Modules</h2>
          <p className="mb-3 text-xs text-slate-500">Switching one on adds what it needs. Switching one off hides it; its data is kept.</p>
          <ul className="divide-y divide-slate-100">
            {MODULES.map((m) => (
              <li key={m.key} className="flex items-start justify-between gap-4 py-3">
                <div>
                  <div className="text-sm font-medium text-slate-800">
                    {m.name} {m.addOn && <span className="text-xs font-normal text-slate-500">(add-on)</span>}
                  </div>
                  <div className="text-xs text-slate-500">{m.description}</div>
                </div>
                <ModuleToggle tenantId={t.id} module={m.key} on={m.key === "core" || on.has(m.key)} locked={m.key === "core"} built={m.available} />
              </li>
            ))}
          </ul>
        </Card>
        <Card className="p-5">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-indigo-700">Users</h2>
          <ul className="mb-4 divide-y divide-slate-100 text-sm">
            {t.users.map((u) => (
              <li key={u.id} className="flex justify-between py-2">
                <span>
                  {u.name} <span className="text-slate-500">· {u.email}</span>
                </span>
                <span className="text-slate-500">
                  {u.role.name}
                  {!u.isActive && " (inactive)"}
                </span>
              </li>
            ))}
          </ul>
          <ResetPasswordForm tenantId={t.id} users={t.users.map((u) => ({ id: u.id, label: `${u.name} (${u.role.name})` }))} />
        </Card>
        <Card className="p-5">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-indigo-700">Recent activity</h2>
          <ul className="space-y-2 text-sm">
            {t.auditLogs.map((a) => (
              <li key={a.id} className="flex justify-between gap-3">
                <span>
                  <span className="font-medium">{a.actor}</span> {a.action} {a.entity}
                  {a.details && <span className="text-slate-500"> - {a.details}</span>}
                </span>
                <span className="shrink-0 text-xs text-slate-400">{a.createdAt.toISOString().slice(0, 16).replace("T", " ")}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
