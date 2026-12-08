import Link from "next/link";
import { platformDb } from "@/lib/db";
import { requirePlatformAdmin } from "@/lib/session";
import { MODULE_BY_KEY, isModuleKey } from "@/lib/modules";
import { Badge, btnPrimary, Card, PageHeader } from "@/components/ui";

// Every client: modules, users, branches, status.
export default async function PlatformHome() {
  await requirePlatformAdmin();
  const tenants = await platformDb.tenant.findMany({
    orderBy: { name: "asc" },
    include: { modules: { where: { enabled: true } }, _count: { select: { users: true, branches: true } } },
  });
  return (
    <div>
      <PageHeader
        title="Clients"
        description={`${tenants.length} client${tenants.length === 1 ? "" : "s"}`}
        action={
          <Link href="/platform/tenants/new" className={btnPrimary}>
            New client
          </Link>
        }
      />
      <div className="p-6">
        <Card>
          {tenants.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No clients yet - add the first one.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3">Workspace</th>
                  <th className="px-4 py-3">Modules</th>
                  <th className="px-4 py-3 text-right">Branches</th>
                  <th className="px-4 py-3 text-right">Users</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tenants.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <Link href={`/platform/tenants/${t.id}`} className="font-medium text-indigo-700 hover:underline">
                        {t.name}
                      </Link>
                      {t.plan && <div className="text-xs text-slate-500">{t.plan}</div>}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{t.slug}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {t.modules
                          .map((m) => m.module)
                          .filter((m) => isModuleKey(m) && m !== "core")
                          .map((m) => (
                            <Badge key={m} tone="indigo">
                              {MODULE_BY_KEY.get(m as never)?.name}
                            </Badge>
                          ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{t._count.branches}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{t._count.users}</td>
                    <td className="px-4 py-3">{t.status === "ACTIVE" ? <Badge tone="green">Active</Badge> : <Badge tone="rose">Suspended</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </div>
  );
}
