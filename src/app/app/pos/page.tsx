import Link from "next/link";
import { branchFilter, requirePermission } from "@/lib/session";
import { Badge, Card, PageHeader } from "@/components/ui";
import { ShoppingCart } from "lucide-react";

export default async function OpenTillPage() {
  const ctx = await requirePermission("pos.sell");
  const tills = await ctx.db.till.findMany({
    where: { isActive: true, branch: { isActive: true, ...branchFilter(ctx) } },
    include: { branch: true, sessions: { where: { status: "OPEN" }, take: 1 } },
    orderBy: [{ branch: { code: "asc" } }, { code: "asc" }],
  });
  return (
    <div>
      <PageHeader title="Open a till" description="Pick the till at your counter. Each till runs on one device and keeps selling without internet." />
      <div className="grid gap-4 p-6 sm:grid-cols-2 xl:grid-cols-3">
        {tills.length === 0 && (
          <p className="text-sm text-slate-500">
            No tills at your branches yet.{ctx.can("pos.manageTills") && <Link href="/app/pos/tills" className="ml-1 text-indigo-600">Set one up</Link>}
          </p>
        )}
        {tills.map((t) => (
          // A full page load (not a client-side link): the till must start as its own page for the
          // service worker to keep it on the device.
          <a key={t.id} href={`/till/${t.id}`} className="group">
            <Card className="flex items-center gap-4 p-5 transition group-hover:border-indigo-300 group-hover:shadow">
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                <ShoppingCart className="h-6 w-6" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">
                  {t.name} <span className="font-mono text-xs text-slate-500">{t.code}</span>
                </span>
                <span className="block text-sm text-slate-500">{t.branch.name}</span>
                <span className="mt-1 flex flex-wrap gap-1.5">
                  {t.sessions.length ? <Badge tone="green">Open</Badge> : <Badge>Closed</Badge>}
                  {t.deviceName && <Badge tone="indigo">{t.deviceName}</Badge>}
                </span>
              </span>
            </Card>
          </a>
        ))}
      </div>
    </div>
  );
}
