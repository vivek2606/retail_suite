"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Catalogue } from "@/lib/pos/catalogue";
import type { ReturnEvent, SaleEvent, TillEvent } from "@/lib/pos/events";
import { formatReceiptNo, priceSale, refundShare } from "@/lib/pos/pricing";
import {
  deviceId as getDeviceId,
  loadState,
  numbersLeft,
  outboxAdd,
  outboxAll,
  outboxDelete,
  outboxPut,
  receiptPut,
  receiptsForSession,
  saveState,
  takeSeq,
  uuid,
  type LocalReceipt,
  type OutboxEntry,
  type TillState,
} from "./till-store";

// The till's engine. Everything a sale needs is on the device; the server
// is told when it can be reached. Nothing here waits for the network
// before a sale is complete.

export type Me = { id: string; name: string; canDiscount: boolean; canReturn: boolean; canClose: boolean };
export type CartLine = { key: string; itemId: string; name: string; sku: string; unitPrice: number; qty: number; discount: number; serial: string | null; isSerialised: boolean; vatExempt: boolean; warrantyMonths: number };
export type PaymentInput = { method: "CASH" | "CARD" | "TRANSFER" | "OTHER"; amount: number; reference?: string };

class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
export class Offline extends Error {
  constructor() {
    super("No connection to the server.");
  }
}

async function api<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new Offline();
  }
  // Not JSON: a sign-in page or an error page from somewhere between us and the server.
  const data = await res.json().catch(() => null);
  if (res.status === 401 || (res.redirected && !data)) throw new ApiError("Please sign in again (your sales are safe on this device).", 401);
  if (!res.ok || !data) throw new ApiError(data?.error ?? `Server error (${res.status}).`, res.status);
  return data as T;
}

const SYNC_EVERY = 15_000;
const CATALOGUE_EVERY = 5 * 60_000;
const LOW_NUMBERS = 100;

export function useTill(tillId: string, me: Me) {
  const [st, setSt] = useState<TillState | null>(null);
  const stRef = useRef<TillState | null>(null);
  const [online, setOnline] = useState(true);
  const [outbox, setOutbox] = useState<OutboxEntry[]>([]);
  const [moved, setMoved] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const syncing = useRef(false);

  const save = useCallback(
    async (next: TillState) => {
      stRef.current = next;
      setSt(next);
      await saveState(tillId, next);
    },
    [tillId],
  );
  const patch = useCallback(async (p: Partial<TillState>) => stRef.current && save({ ...stRef.current, ...p }), [save]);
  const refreshOutbox = useCallback(async () => setOutbox(await outboxAll(tillId)), [tillId]);

  // Remember whether the last call reached the server.
  const call = useCallback(async <T,>(path: string, body?: unknown) => {
    try {
      const r = await api<T>(path, body);
      setOnline(true);
      return r;
    } catch (e) {
      if (e instanceof Offline) setOnline(false);
      throw e;
    }
  }, []);

  const refreshCatalogue = useCallback(async () => {
    const s = stRef.current;
    if (!s) return;
    const c = await call<Catalogue>(`/api/pos/catalogue?tillId=${encodeURIComponent(tillId)}`);
    // Sales still on this device have already taken stock the server doesn't know about yet.
    const unsent = (await outboxAll(tillId)).map((e) => e.event).filter((e): e is SaleEvent => e.type === "sale");
    for (const e of unsent)
      for (const l of e.lines) {
        const item = c.items.find((i) => i.id === l.itemId);
        if (item) item.stock -= l.qty;
        if (l.serial && c.serials[l.itemId]) c.serials[l.itemId] = c.serials[l.itemId].filter((x) => x !== l.serial);
      }
    const cur = stRef.current!;
    // Taken over on another device that had the till open: carry on with its session.
    const session = cur.session ?? (c.openSession && c.till.deviceId === cur.deviceId ? { ...c.openSession, openedAt: String(c.openSession.openedAt) } : null);
    if (cur.bound && c.till.deviceId !== cur.deviceId) setMoved(true);
    await save({ ...cur, catalogue: c, session });
  }, [call, save, tillId]);

  const topUpNumbers = useCallback(async () => {
    const s = stRef.current;
    if (!s?.bound || numbersLeft(s) >= LOW_NUMBERS) return;
    const r = await call<{ block: { from: number; to: number } }>("/api/pos/block", { tillId, deviceId: s.deviceId });
    const cur = stRef.current!;
    await save({ ...cur, blocks: [...cur.blocks, r.block] });
  }, [call, save, tillId]);

  const sync = useCallback(async () => {
    const s = stRef.current;
    if (!s || syncing.current) return;
    syncing.current = true;
    try {
      for (;;) {
        const batch = (await outboxAll(tillId)).filter((e) => !e.error).slice(0, 25);
        if (!batch.length) break;
        const r = await call<{ results: { id: string; ok: boolean; error?: string; retry?: boolean }[]; bound: boolean }>("/api/pos/sync", { tillId, deviceId: s.deviceId, events: batch.map((e) => e.event) });
        if (!r.bound && s.bound) setMoved(true);
        let progressed = false;
        for (const res of r.results) {
          const entry = batch.find((e) => e.id === res.id);
          if (!entry) continue;
          if (res.ok) {
            await outboxDelete(entry.id);
            progressed = true;
          } else if (!res.retry) {
            await outboxPut({ ...entry, error: res.error ?? "Refused by the server." });
            progressed = true;
          }
        }
        if (!progressed) break;
      }
      await patch({ lastSync: new Date().toISOString() });
      await topUpNumbers();
    } catch (e) {
      if (!(e instanceof Offline)) setNotice(e instanceof Error ? e.message : String(e));
    } finally {
      syncing.current = false;
      await refreshOutbox();
    }
  }, [call, patch, refreshOutbox, tillId, topUpNumbers]);

  // Start: load what's on the device, then catch up with the server if it can be reached.
  useEffect(() => {
    let stop = false;
    (async () => {
      const saved = await loadState(tillId);
      const state: TillState = saved ?? { deviceId: await getDeviceId(), bound: false, blocks: [], nextSeq: 1, session: null, catalogue: null, paper: "A4", lastSync: null };
      if (stop) return;
      await save(state);
      await refreshOutbox();
      try {
        await refreshCatalogue();
        await sync();
      } catch (e) {
        if (!(e instanceof Offline)) setNotice(e instanceof Error ? e.message : String(e));
      }
    })();
    const goOnline = () => void sync();
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", () => setOnline(false));
    const t1 = setInterval(() => void sync(), SYNC_EVERY);
    const t2 = setInterval(() => void refreshCatalogue().catch(() => {}), CATALOGUE_EVERY);
    return () => {
      stop = true;
      window.removeEventListener("online", goOnline);
      clearInterval(t1);
      clearInterval(t2);
    };
  }, [tillId, save, refreshOutbox, refreshCatalogue, sync]);

  // ---------------------------------------------------------------- actions

  const bind = useCallback(
    async (deviceName: string, takeOver: boolean) => {
      const s = stRef.current!;
      const r = await call<{ block: { from: number; to: number } }>("/api/pos/bind", { tillId, deviceId: s.deviceId, deviceName, takeOver });
      setMoved(false);
      await save({ ...stRef.current!, bound: true, blocks: [r.block], nextSeq: r.block.from });
      await refreshCatalogue();
    },
    [call, refreshCatalogue, save, tillId],
  );

  const queue = useCallback(
    async (event: TillEvent) => {
      await outboxAdd(event);
      await refreshOutbox();
      void sync();
    },
    [refreshOutbox, sync],
  );

  const openSession = useCallback(
    async (openingFloat: number) => {
      const id = `ses-${uuid()}`;
      const openedAt = new Date().toISOString();
      await queue({ type: "open", id, tillId, openedAt: new Date(openedAt), openingFloat, cashierId: me.id });
      await patch({ session: { id, openedAt, openingFloat, openedByName: me.name } });
    },
    [me, patch, queue, tillId],
  );

  const nextReceiptNo = useCallback(async () => {
    const s = stRef.current!;
    const t = takeSeq(s);
    if (!t) throw new Error("This till has used all its receipt numbers. Connect to the internet for a moment to get more.");
    await save(t.state);
    return formatReceiptNo(s.catalogue!.till.code, t.seq);
  }, [save]);

  const recordSale = useCallback(
    async (input: { lines: CartLine[]; payments: PaymentInput[]; tendered: number; changeGiven: number; customer: { name: string; phone: string } | null; approvedBy: { id: string; name: string } | null; custom: Record<string, unknown>; notes: string }) => {
      const s = stRef.current!;
      const c = s.catalogue!;
      const priced = priceSale(input.lines, c.settings);
      const receiptNo = await nextReceiptNo();
      const at = new Date().toISOString();
      const id = `sale-${uuid()}`;
      const event: SaleEvent = {
        type: "sale",
        id,
        tillId,
        sessionId: s.session!.id,
        cashierId: me.id,
        receiptNo,
        soldAt: new Date(at),
        customer: input.customer,
        lines: input.lines.map((l) => ({ itemId: l.itemId, qty: l.qty, unitPrice: l.unitPrice, discount: l.discount, serial: l.serial })),
        payments: input.payments,
        changeGiven: input.changeGiven,
        total: priced.total,
        approvedById: input.approvedBy?.id ?? null,
        notes: input.notes || null,
        custom: input.custom,
      };
      const receipt: LocalReceipt = {
        id,
        sessionId: s.session!.id,
        tillId,
        kind: "SALE",
        receiptNo,
        at,
        cashierName: me.name,
        customer: input.customer,
        lines: input.lines.map((l, i) => ({ name: l.name, sku: l.sku, serial: l.serial, qty: l.qty, unitPrice: l.unitPrice, discount: l.discount, lineTotal: priced.lines[i].lineTotal, vatAmount: priced.lines[i].vatAmount, warrantyMonths: l.warrantyMonths })),
        subtotal: priced.subtotal,
        discountTotal: priced.discountTotal,
        vatTotal: priced.vatTotal,
        total: priced.total,
        payments: input.payments,
        changeGiven: input.changeGiven,
        tendered: input.tendered,
        approvedByName: input.approvedBy?.name ?? null,
        custom: input.custom,
      };
      // Saved on the device first: from here the sale can't be lost.
      await receiptPut(receipt);
      await outboxAdd(event);
      // Stock shown on this till goes down straight away.
      const items = c.items.map((i) => {
        const sold = input.lines.filter((l) => l.itemId === i.id).reduce((n, l) => n + l.qty, 0);
        return sold ? { ...i, stock: i.stock - sold } : i;
      });
      const serials = { ...c.serials };
      for (const l of input.lines) if (l.serial && serials[l.itemId]) serials[l.itemId] = serials[l.itemId].filter((x) => x !== l.serial);
      await save({ ...stRef.current!, catalogue: { ...c, items, serials } });
      await refreshOutbox();
      void sync();
      return receipt;
    },
    [me, nextReceiptNo, refreshOutbox, save, sync, tillId],
  );

  const recordReturn = useCallback(
    async (input: {
      original: { id: string; receiptNo: string; customerName: string | null; customerPhone: string | null };
      lines: { id: string; itemId: string; name: string; serial: string | null; soldQty: number; qty: number; lineTotal: number; vatAmount: number }[];
      method: PaymentInput["method"];
      reason: string;
    }) => {
      const s = stRef.current!;
      const c = s.catalogue!;
      const receiptNo = await nextReceiptNo();
      const at = new Date().toISOString();
      const id = `ret-${uuid()}`;
      const shares = input.lines.map((l) => refundShare(l.soldQty, l.lineTotal, l.vatAmount, l.qty));
      const total = shares.reduce((n, x) => n + x.lineTotal, 0);
      const event: ReturnEvent = {
        type: "return",
        id,
        tillId,
        sessionId: s.session!.id,
        cashierId: me.id,
        receiptNo,
        soldAt: new Date(at),
        originalSaleId: input.original.id,
        lines: input.lines.map((l) => ({ saleLineId: l.id, qty: l.qty })),
        payments: [{ method: input.method, amount: total }],
        reason: input.reason,
      };
      const receipt: LocalReceipt = {
        id,
        sessionId: s.session!.id,
        tillId,
        kind: "RETURN",
        receiptNo,
        at,
        cashierName: me.name,
        customer: input.original.customerName || input.original.customerPhone ? { name: input.original.customerName ?? "", phone: input.original.customerPhone ?? "" } : null,
        lines: input.lines.map((l, i) => ({ name: l.name, sku: c.items.find((x) => x.id === l.itemId)?.sku ?? "", serial: l.serial, qty: l.qty, unitPrice: Math.round(shares[i].lineTotal / l.qty), discount: 0, lineTotal: shares[i].lineTotal, vatAmount: shares[i].vatAmount, warrantyMonths: 0 })),
        subtotal: total,
        discountTotal: 0,
        vatTotal: shares.reduce((n, x) => n + x.vatAmount, 0),
        total,
        payments: event.payments,
        changeGiven: 0,
        originalReceiptNo: input.original.receiptNo,
        reason: input.reason,
      };
      await receiptPut(receipt);
      await outboxAdd(event);
      const items = c.items.map((i) => {
        const back = input.lines.filter((l) => l.itemId === i.id).reduce((n, l) => n + l.qty, 0);
        return back ? { ...i, stock: i.stock + back } : i;
      });
      const serials = { ...c.serials };
      for (const l of input.lines) if (l.serial) serials[l.itemId] = [...(serials[l.itemId] ?? []), l.serial];
      await save({ ...stRef.current!, catalogue: { ...c, items, serials } });
      await refreshOutbox();
      void sync();
      return receipt;
    },
    [me, nextReceiptNo, refreshOutbox, save, sync, tillId],
  );

  const sessionReceipts = useCallback(async () => (stRef.current?.session ? receiptsForSession(stRef.current.session.id) : []), []);

  const closeSession = useCallback(
    async (countedCash: number, notes: string) => {
      const s = stRef.current!;
      await sync();
      const left = (await outboxAll(tillId)).filter((e) => !e.error);
      if (left.length) throw new Error(`${left.length} sale(s) still waiting to send. Check the connection and try again.`);
      const made = (await receiptsForSession(s.session!.id)).length;
      const r = await call<Record<string, unknown>>("/api/pos/session/close", { sessionId: s.session!.id, countedCash, notes, receiptsMade: made });
      await patch({ session: null });
      return r;
    },
    [call, patch, sync, tillId],
  );

  return { st, online, outbox, moved, notice, setNotice, bind, openSession, recordSale, recordReturn, closeSession, sync, refreshCatalogue, patch, call, sessionReceipts };
}
