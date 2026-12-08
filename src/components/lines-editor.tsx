"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { inputCls } from "./ui";

// Lines of a purchase order, goods received or transfer. Pick an item by
// typing or scanning its barcode / SKU; for serialised items, scan each
// unit's serial into the box (a scanner ends each one with Enter).
// Posted as JSON in a hidden "lines" input.

export type PickItem = { id: string; sku: string; barcode: string | null; name: string; isSerialised: boolean; cost: number /* naira */ };
type Line = { key: number; itemId: string; qty: string; unitCost: string; serials: string };

export function LinesEditor({
  items,
  withCost,
  withSerials,
  initial = [],
}: {
  items: PickItem[];
  withCost: boolean;
  withSerials: boolean;
  initial?: { itemId: string; qty: number; unitCost?: number }[];
}) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const [lines, setLines] = useState<Line[]>(initial.map((l, k) => ({ key: k, itemId: l.itemId, qty: String(l.qty), unitCost: String(l.unitCost ?? byId.get(l.itemId)?.cost ?? ""), serials: "" })));
  const [find, setFind] = useState("");
  const [msg, setMsg] = useState("");

  const add = (text: string) => {
    const t = text.trim().toLowerCase();
    if (!t) return;
    const item = items.find((i) => i.sku.toLowerCase() === t || i.barcode?.toLowerCase() === t || `${i.sku} - ${i.name}`.toLowerCase() === t);
    if (!item) return setMsg(`No item "${text}". Type part of the name and pick from the list.`);
    setMsg("");
    setFind("");
    setLines((ls) => {
      const existing = ls.find((l) => l.itemId === item.id);
      if (existing && !item.isSerialised) return ls.map((l) => (l === existing ? { ...l, qty: String(Number(l.qty || 0) + 1) } : l));
      if (existing) return ls;
      return [...ls, { key: Date.now(), itemId: item.id, qty: item.isSerialised && withSerials ? "0" : "1", unitCost: String(item.cost || ""), serials: "" }];
    });
  };
  const set = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const serialList = (s: string) => s.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);

  const json = JSON.stringify(
    lines.map((l) => {
      const item = byId.get(l.itemId);
      const serials = withSerials && item?.isSerialised ? serialList(l.serials) : [];
      return { itemId: l.itemId, qty: withSerials && item?.isSerialised ? serials.length : Number(l.qty), unitCost: Number(String(l.unitCost).replace(/,/g, "")), serials };
    }),
  );

  return (
    <div className="space-y-3">
      <input type="hidden" name="lines" value={json} />
      <div className="flex gap-2">
        <input
          list="lines-items"
          value={find}
          onChange={(e) => {
            setFind(e.target.value);
            if (items.some((i) => `${i.sku} - ${i.name}` === e.target.value)) add(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add(find);
            }
          }}
          placeholder="Scan a barcode, or type an item's name or SKU"
          className={inputCls}
        />
        <datalist id="lines-items">
          {items.map((i) => (
            <option key={i.id} value={`${i.sku} - ${i.name}`} />
          ))}
        </datalist>
      </div>
      {msg && <p className="text-sm text-rose-600">{msg}</p>}
      {lines.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2">Item</th>
                <th className="w-24 px-3 py-2">Qty</th>
                {withCost && <th className="w-36 px-3 py-2">Unit cost (₦)</th>}
                {withSerials && <th className="px-3 py-2">Serial numbers</th>}
                <th className="w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lines.map((l) => {
                const item = byId.get(l.itemId);
                const serialised = !!item?.isSerialised && withSerials;
                const n = serialList(l.serials).length;
                return (
                  <tr key={l.key} className="align-top">
                    <td className="px-3 py-2">
                      <div className="font-medium">{item?.name}</div>
                      <div className="text-xs text-slate-500">{item?.sku}</div>
                    </td>
                    <td className="px-3 py-2">{serialised ? <span className="inline-block pt-2 font-medium">{n}</span> : <input value={l.qty} onChange={(e) => set(l.key, { qty: e.target.value })} inputMode="numeric" className={inputCls} />}</td>
                    {withCost && (
                      <td className="px-3 py-2">
                        <input value={l.unitCost} onChange={(e) => set(l.key, { unitCost: e.target.value })} inputMode="decimal" className={inputCls} />
                      </td>
                    )}
                    {withSerials && (
                      <td className="px-3 py-2">
                        {serialised ? (
                          <textarea value={l.serials} onChange={(e) => set(l.key, { serials: e.target.value })} rows={Math.min(6, Math.max(2, n + 1))} placeholder="Scan each unit's serial / IMEI, one per line" className={`${inputCls} font-mono text-xs`} />
                        ) : (
                          <span className="text-xs text-slate-400">No serials</span>
                        )}
                      </td>
                    )}
                    <td className="px-2 py-2">
                      <button type="button" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} className="rounded p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Remove line">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
