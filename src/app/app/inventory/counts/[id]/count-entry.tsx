"use client";

import { useActionState, useRef, useState } from "react";
import { btnPrimary, FormMessage, inputCls, type FormState } from "@/components/ui";
import type { PickItem } from "@/components/lines-editor";

// Count one item at a time: scan or pick it, then type the number found
// (or scan each serial for serialised items).
export function CountEntry({ items, action }: { items: PickItem[]; action: (prev: FormState | undefined, fd: FormData) => Promise<FormState> }) {
  const [find, setFind] = useState("");
  const [picked, setPicked] = useState<PickItem | null>(null);
  const findRef = useRef<HTMLInputElement>(null);
  const [state, act, pending] = useActionState<FormState, FormData>(async (prev, fd) => {
    const r = await action(prev, fd);
    if (r.ok) {
      setPicked(null);
      setFind("");
      setTimeout(() => findRef.current?.focus(), 0);
    }
    return r;
  }, {});
  const pick = (text: string) => {
    const t = text.trim().toLowerCase();
    const item = items.find((i) => i.sku.toLowerCase() === t || i.barcode?.toLowerCase() === t || `${i.sku} - ${i.name}`.toLowerCase() === t);
    if (item) setPicked(item);
    return item;
  };
  return (
    <form action={act} className="space-y-3">
      <input type="hidden" name="itemId" value={picked?.id ?? ""} />
      <input
        ref={findRef}
        autoFocus
        list="count-items"
        value={picked ? `${picked.sku} - ${picked.name}` : find}
        onChange={(e) => {
          setPicked(null);
          setFind(e.target.value);
          pick(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !picked) {
            e.preventDefault();
            pick(find);
          }
        }}
        placeholder="Scan or type the item"
        className={inputCls}
      />
      <datalist id="count-items">
        {items.map((i) => (
          <option key={i.id} value={`${i.sku} - ${i.name}`} />
        ))}
      </datalist>
      {picked &&
        (picked.isSerialised ? (
          <textarea name="serials" autoFocus rows={5} placeholder="Scan every unit's serial / IMEI on the shelf, one per line" className={`${inputCls} font-mono text-xs`} />
        ) : (
          <input name="qty" autoFocus inputMode="numeric" placeholder="Number counted" className={inputCls} />
        ))}
      <div className="flex items-center gap-3">
        <button disabled={pending || !picked} className={btnPrimary}>
          Save count for this item
        </button>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
