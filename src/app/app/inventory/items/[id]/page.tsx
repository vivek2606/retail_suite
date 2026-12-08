import Link from "next/link";
import { notFound } from "next/navigation";
import { branchFilter, requirePermission } from "@/lib/session";
import { activeFields, showCustomValue } from "@/lib/custom-fields";
import { formatMoney } from "@/lib/money";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Field, inputCls, PageHeader } from "@/components/ui";
import { adjustItem, saveItem } from "../../actions";
import { itemCategories, ItemFields } from "../item-fields";
import { dateTime, SERIAL_STATUS, warrantyBadge } from "../../format";

const MOVE_LABEL: Record<string, string> = { RECEIVE: "Received", SALE: "Sold", RETURN: "Returned", TRANSFER_OUT: "Sent", TRANSFER_IN: "Arrived", ADJUST: "Adjusted", COUNT: "Count" };

export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePermission("inventory.view");
  const { id } = await params;
  const item = await ctx.db.item.findUnique({ where: { id } });
  if (!item) notFound();
  const [branches, stock, serials, moves, defs, categories] = await Promise.all([
    ctx.db.branch.findMany({ where: { isActive: true }, orderBy: { code: "asc" } }),
    ctx.db.stockLevel.findMany({ where: { itemId: id } }),
    item.isSerialised ? ctx.db.serialUnit.findMany({ where: { itemId: id }, include: { branch: true }, orderBy: [{ status: "asc" }, { serial: "asc" }], take: 300 }) : [],
    ctx.db.stockMove.findMany({ where: { itemId: id }, orderBy: { createdAt: "desc" }, take: 50 }),
    activeFields(ctx.db, "ITEM"),
    itemCategories(ctx.db),
  ]);
  const myBranches = await ctx.db.branch.findMany({ where: { isActive: true, ...branchFilter(ctx) }, orderBy: { code: "asc" } });
  const branchCode = new Map(branches.map((b) => [b.id, b.code]));
  const showCost = ctx.can("inventory.viewCost");

  return (
    <div>
      <PageHeader
        title={item.name}
        description={
          <>
            {item.sku} · {formatMoney(item.sellPrice)}
            {showCost && ` · average cost ${formatMoney(item.avgCost)}`}
            {item.warrantyMonths > 0 && ` · ${item.warrantyMonths}-month warranty`}
          </>
        }
        action={
          <Link href="/app/inventory" className="text-sm text-indigo-600">
            ← All items
          </Link>
        }
      />
      <div className="space-y-6 p-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {branches.map((b) => {
            const q = stock.find((s) => s.branchId === b.id)?.qty ?? 0;
            return (
              <Card key={b.id} className="p-4">
                <div className="text-xs text-slate-500">{b.name}</div>
                <div className={`text-2xl font-semibold tabular-nums ${q < 0 ? "text-rose-600" : ""}`}>{q}</div>
              </Card>
            );
          })}
        </div>

        {defs.some((f) => showCustomValue(f, (item.custom as Record<string, unknown>)[f.key])) && (
          <Card className="flex flex-wrap gap-x-8 gap-y-2 p-4 text-sm">
            {defs.map((f) => {
              const v = showCustomValue(f, (item.custom as Record<string, unknown>)[f.key]);
              return v ? (
                <div key={f.id}>
                  <span className="text-slate-500">{f.label}:</span> {v}
                </div>
              ) : null;
            })}
          </Card>
        )}

        {item.isSerialised && (
          <Card>
            <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold">Units ({serials.filter((s) => s.status === "IN_STOCK").length} in stock)</h2>
            {serials.length === 0 ? (
              <p className="p-4 text-sm text-slate-500">No units yet - they appear when goods are received.</p>
            ) : (
              <div className="max-h-96 overflow-y-auto">
                <table className="w-full text-sm">
                  <tbody className="divide-y divide-slate-100">
                    {serials.map((s) => (
                      <tr key={s.id}>
                        <td className="px-4 py-2 font-mono text-xs">{s.serial}</td>
                        <td className="px-4 py-2">
                          <Badge tone={SERIAL_STATUS[s.status].tone}>{SERIAL_STATUS[s.status].label}</Badge>
                        </td>
                        <td className="px-4 py-2 text-slate-600">{s.branch?.name}</td>
                        <td className="px-4 py-2">{warrantyBadge(s.warrantyEnd)}</td>
                        {showCost && <td className="px-4 py-2 text-right tabular-nums text-slate-500">{formatMoney(s.cost)}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        )}

        <Card>
          <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold">Recent stock movements</h2>
          {moves.length === 0 ? (
            <p className="p-4 text-sm text-slate-500">None yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <tbody className="divide-y divide-slate-100">
                  {moves.map((m) => (
                    <tr key={m.id}>
                      <td className="whitespace-nowrap px-4 py-2 text-slate-500">{dateTime(m.createdAt, ctx.settings.timezone)}</td>
                      <td className="px-4 py-2">{MOVE_LABEL[m.kind]}</td>
                      <td className="px-4 py-2">{branchCode.get(m.branchId)}</td>
                      <td className={`px-4 py-2 text-right font-medium tabular-nums ${m.qty < 0 ? "text-rose-600" : "text-emerald-700"}`}>{m.qty > 0 ? `+${m.qty}` : m.qty}</td>
                      <td className="px-4 py-2 font-mono text-xs">{m.serial}</td>
                      <td className="px-4 py-2 text-slate-600">
                        {m.refNo} {m.note && <span className="text-slate-400">· {m.note}</span>}
                      </td>
                      <td className="px-4 py-2 text-slate-500">{m.userName}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {ctx.can("inventory.adjust") && myBranches.length > 0 && (
          <Card className="p-5">
            <h2 className="mb-1 text-sm font-semibold">Adjust stock</h2>
            <p className="mb-3 text-sm text-slate-500">{item.isSerialised ? "Write off a damaged or lost unit. New units come in through Goods received." : "For damage, loss or stock found. For a full check, use Stock counts."}</p>
            <ActionForm action={adjustItem.bind(null, item.id)} submit={item.isSerialised ? "Write off" : "Adjust"} className="grid gap-3 sm:grid-cols-4 sm:items-end">
              <Field label="Branch">
                <select name="branchId" className={inputCls}>
                  {myBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </Field>
              {item.isSerialised ? (
                <Field label="Serial number">
                  <input name="serial" className={`${inputCls} font-mono`} />
                </Field>
              ) : (
                <Field label="Add (+) or remove (-)">
                  <input name="qty" inputMode="numeric" placeholder="-1" className={inputCls} />
                </Field>
              )}
              <Field label="Reason">
                <input name="reason" placeholder="Damaged in store" className={inputCls} />
              </Field>
            </ActionForm>
          </Card>
        )}

        {ctx.can("inventory.items") && (
          <Card className="p-5">
            <h2 className="mb-3 text-sm font-semibold">Edit item</h2>
            <ActionForm action={saveItem.bind(null, item.id)} submit="Save">
              <ItemFields item={item} defs={defs} categories={categories} pricesIncludeVat={ctx.settings.pricesIncludeVat} />
            </ActionForm>
          </Card>
        )}
      </div>
    </div>
  );
}
