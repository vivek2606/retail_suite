// The till's memory in the browser (IndexedDB), so it keeps selling with
// no internet and survives a reload or power cut:
//   kv        - this device's id, each till's state and price list
//   outbox    - sales, returns and till openings not yet on the server
//   receipts  - copies of this device's receipts, for reprints and day end
import type { Catalogue } from "@/lib/pos/catalogue";
import type { TillEvent } from "@/lib/pos/events";

const DB_NAME = "retail-till";
let dbp: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const d = req.result;
      d.createObjectStore("kv");
      d.createObjectStore("outbox", { keyPath: "id" });
      const r = d.createObjectStore("receipts", { keyPath: "id" });
      r.createIndex("session", "sessionId");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

function run<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  return db().then(
    (d) =>
      new Promise<T>((resolve, reject) => {
        const tx = d.transaction(store, mode);
        const req = fn(tx.objectStore(store));
        tx.oncomplete = () => resolve(req ? req.result : (undefined as T));
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error("Storage write was cancelled (is the device out of space?)"));
      }),
  );
}

export const kvGet = <T>(key: string) => run<T | undefined>("kv", "readonly", (s) => s.get(key) as IDBRequest<T | undefined>);
export const kvSet = (key: string, value: unknown) => run("kv", "readwrite", (s) => void s.put(value, key));

// ---------------------------------------------------------------- outbox

export type OutboxEntry = { id: string; n: number; event: TillEvent; error?: string };
let counter = 0;
export const outboxAdd = (event: TillEvent) => run("outbox", "readwrite", (s) => void s.put({ id: event.id, n: Date.now() * 1000 + (counter++ % 1000), event } satisfies OutboxEntry));
export const outboxAll = async (tillId: string) => (await run<OutboxEntry[]>("outbox", "readonly", (s) => s.getAll())).filter((e) => e.event.tillId === tillId).sort((a, b) => a.n - b.n);
export const outboxDelete = (id: string) => run("outbox", "readwrite", (s) => void s.delete(id));
export const outboxPut = (e: OutboxEntry) => run("outbox", "readwrite", (s) => void s.put(e));

// ---------------------------------------------------------------- receipts

export type LocalReceipt = {
  id: string;
  sessionId: string;
  tillId: string;
  kind: "SALE" | "RETURN";
  receiptNo: string;
  at: string;
  cashierName: string;
  customer?: { name: string; phone: string } | null;
  lines: { name: string; sku: string; serial?: string | null; qty: number; unitPrice: number; discount: number; lineTotal: number; vatAmount: number; warrantyMonths: number }[];
  subtotal: number;
  discountTotal: number;
  vatTotal: number;
  total: number;
  payments: { method: string; amount: number; reference?: string | null }[];
  changeGiven: number;
  tendered?: number;
  approvedByName?: string | null;
  originalReceiptNo?: string;
  reason?: string;
  custom?: Record<string, unknown>;
};
export const receiptPut = (r: LocalReceipt) => run("receipts", "readwrite", (s) => void s.put(r));
export const receiptsForSession = (sessionId: string) => run<LocalReceipt[]>("receipts", "readonly", (s) => s.index("session").getAll(sessionId));

// ---------------------------------------------------------------- the till's own state

export type Block = { from: number; to: number };
export type TillState = {
  deviceId: string;
  bound: boolean;
  blocks: Block[]; // receipt numbers this device may use, oldest first
  nextSeq: number;
  session: { id: string; openedAt: string; openingFloat: number; openedByName: string } | null;
  catalogue: Catalogue | null;
  paper: "A4" | "80mm" | "58mm";
  lastSync: string | null;
};

export async function deviceId(): Promise<string> {
  let id = await kvGet<string>("deviceId");
  if (!id) {
    id = `dev-${uuid()}`;
    await kvSet("deviceId", id);
  }
  return id;
}

export const loadState = (tillId: string) => kvGet<TillState>(`till:${tillId}`);
export const saveState = (tillId: string, s: TillState) => kvSet(`till:${tillId}`, s);

// Receipt numbers left before the device must reach the server for more.
export const numbersLeft = (s: TillState) => s.blocks.reduce((n, b) => n + Math.max(0, b.to - Math.max(b.from, s.nextSeq) + 1), 0);

// Takes the next receipt number (moving on to the next block when one is used up).
export function takeSeq(s: TillState): { seq: number; state: TillState } | null {
  const blocks = s.blocks.filter((b) => b.to >= s.nextSeq);
  if (!blocks.length) return null;
  const seq = Math.max(s.nextSeq, blocks[0].from);
  return { seq, state: { ...s, blocks, nextSeq: seq + 1 } };
}

// ---------------------------------------------------------------- helpers

// Works without https too (crypto.randomUUID needs a secure page).
export function uuid(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// A manager's PIN, checked here with no connection. Same parameters as src/lib/pos/pin.ts.
export async function pinMatches(pin: string, saltHex: string, hashHex: string): Promise<boolean> {
  if (!crypto.subtle) return false; // needs https (or localhost)
  const salt = new Uint8Array(saltHex.match(/../g)!.map((h) => parseInt(h, 16)));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 100_000 }, key, 256);
  const hex = [...new Uint8Array(bits)].map((x) => x.toString(16).padStart(2, "0")).join("");
  return hex === hashHex;
}
