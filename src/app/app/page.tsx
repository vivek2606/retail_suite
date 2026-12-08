import { requireTenantUser } from "@/lib/session";
import { MODULES } from "@/lib/modules";
import { Badge, Card, PageHeader } from "@/components/ui";

export default async function TenantHome() {
  const ctx = await requireTenantUser();
  const [branches, users] = await Promise.all([ctx.db.branch.count({ where: { isActive: true } }), ctx.db.user.count({ where: { isActive: true } })]);
  const mine = MODULES.filter((m) => ctx.has(m.key));
  return (
    <div>
      <PageHeader title={`Welcome, ${ctx.user.name.split(" ")[0]}`} description={`${ctx.tenant.name} · ${branches} branch${branches === 1 ? "" : "es"} · ${users} user${users === 1 ? "" : "s"}`} />
      <div className="p-6">
        <h2 className="mb-3 text-sm font-semibold text-slate-700">Your modules</h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {mine.map((m) => (
            <Card key={m.key} className="p-4">
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-semibold text-slate-900">{m.name}</h3>
                {m.available ? <Badge tone="green">Ready</Badge> : <Badge tone="amber">Coming soon</Badge>}
              </div>
              <p className="mt-1 text-sm text-slate-500">{m.description}</p>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
