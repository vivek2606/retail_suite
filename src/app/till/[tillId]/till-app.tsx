"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, LogOut, Minus, Plus, Printer, RefreshCw, Search, Trash2, Undo2, Wifi, WifiOff, X } from "lucide-react";
import { naira, nairaToKobo } from "@/lib/money";
import { discountPct, needsApproval, priceSale, refundShare } from "@/lib/pos/pricing";
import type { CatalogueItem } from "@/lib/pos/catalogue";
import { methodLabel, PrintStyle, Receipt } from "./receipt";
import { numbersLeft, pinMatches, uuid, type LocalReceipt } from "./till-store";
import { Offline, useTill, type CartLine, type Me, type PaymentInput } from "./use-till";

const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500";
const btn = "inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 font-semibold disabled:opacity-40";
const primary = `${btn} bg-indigo-600 text-white hover:bg-indigo-500`;
const secondary = `${btn} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;
const small = "inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50";
const kobo = (s: string) => {
  const k = nairaToKobo(s);
  return Number.isFinite(k) ? k : 0;
};
const errMsg = (e: unknown) => (e instanceof Offline ? "No connection - try again when the internet is back." : e instanceof Error ? e.message : String(e));

type View = { kind: "sell" } | { kind: "pay" } | { kind: "receipt"; r: LocalReceipt } | { kind: "return" } | { kind: "report"; close: boolean };

export function TillApp({ tillId, me }: { tillId: string; me: Me }) {
  const t = useTill(tillId, me);
  const [view, setView] = useState<View>({ kind: "sell" });
  const [cart, setCart] = useState<CartLine[]>([]);
  const st = t.st;
  const c = st?.catalogue;

  useEffect(() => {
    // The service worker keeps this page (and its code) on the device for offline use.
    if (!("serviceWorker" in navigator)) return;
    const handOver = () => {
      const urls = [location.href, ...performance.getEntriesByType("resource").map((e) => e.name)].filter((u) => u.startsWith(location.origin) && (u.includes("/_next/static/") || u === location.href));
      navigator.serviceWorker.controller?.postMessage({ type: "cache", urls });
    };
    navigator.serviceWorker.register("/sw.js", { scope: "/till/" }).then(() => navigator.serviceWorker.ready).then(() => (navigator.serviceWorker.controller ? handOver() : navigator.serviceWorker.addEventListener("controllerchange", handOver, { once: true }))).catch(() => {});
  }, []);

  if (!st) return <Centered>Starting the till…</Centered>;
  if (!c)
    return (
      <Centered>
        <p>{t.online ? "Loading prices…" : "This device hasn't loaded this till yet. Connect to the internet once to set it up; after that it works offline."}</p>
        {t.notice && <p className="mt-2 text-rose-600">{t.notice}</p>}
      </Centered>
    );

  return (
    <div className="flex h-dvh flex-col bg-slate-100" style={{ ["--brand" as string]: c.business.color }}>
      <PrintStyle paper={st.paper} />
      <Header t={t} onReturn={() => setView({ kind: "return" })} onReport={(close) => setView({ kind: "report", close })} me={me} />
      {t.notice && (
        <div className="flex items-center justify-between bg-amber-100 px-4 py-2 text-sm text-amber-900">
          {t.notice}
          <button onClick={() => t.setNotice(null)} aria-label="Dismiss">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      <div className="min-h-0 flex-1">
        {!st.bound || t.moved ? (
          <Setup t={t} me={me} />
        ) : view.kind === "report" ? (
          // Stays up after the close, to print the Z report.
          <Report t={t} close={view.close} back={() => setView({ kind: "sell" })} />
        ) : !st.session ? (
          <OpenTill t={t} />
        ) : view.kind === "return" ? (
          <ReturnScreen t={t} me={me} done={(r) => setView(r ? { kind: "receipt", r } : { kind: "sell" })} />
        ) : (
          <Sell t={t} cart={cart} setCart={setCart} pay={() => setView({ kind: "pay" })} me={me} />
        )}
      </div>
      {view.kind === "pay" && st.session && (
        <PayDialog
          t={t}
          cart={cart}
          me={me}
          cancel={() => setView({ kind: "sell" })}
          done={(r) => {
            setCart([]);
            setView({ kind: "receipt", r });
          }}
        />
      )}
      {view.kind === "receipt" && <ReceiptDialog r={view.r} t={t} next={() => setView({ kind: "sell" })} />}
    </div>
  );
}

type T = ReturnType<typeof useTill>;

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex h-dvh items-center justify-center p-6 text-center text-slate-600">{children}</div>;
}

// ---------------------------------------------------------------- header

function Header({ t, me, onReturn, onReport }: { t: T; me: Me; onReturn: () => void; onReport: (close: boolean) => void }) {
  const st = t.st!;
  const c = st.catalogue!;
  const waiting = t.outbox.filter((e) => !e.error).length;
  const problems = t.outbox.filter((e) => e.error);
  return (
    <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-slate-200 bg-white px-3 py-2 text-sm sm:px-4">
      <div className="mr-auto min-w-0 basis-full sm:basis-auto">
        <div className="truncate font-semibold">
          {c.business.appName} · {c.till.name} ({c.till.code})
        </div>
        <div className="truncate text-xs text-slate-500">
          {c.till.branchName} · {me.name}
          {st.session && ` · open since ${new Date(st.session.openedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`}
        </div>
      </div>
      <button onClick={() => void t.sync()} className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium ${t.online ? "bg-emerald-50 text-emerald-700" : "bg-amber-100 text-amber-800"}`} title="Send now">
        {t.online ? <Wifi className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}
        {t.online ? "Online" : "Offline - still selling"}
        {waiting > 0 && <span className="rounded-full bg-white/70 px-1.5">{waiting} to send</span>}
      </button>
      {problems.length > 0 && (
        <span className="rounded-full bg-rose-100 px-3 py-1 font-medium text-rose-700" title={problems.map((p) => `${p.id}: ${p.error}`).join("\n")}>
          {problems.length} not accepted - tell a manager
        </span>
      )}
      {st.bound && st.session && (
        <div className="flex flex-wrap gap-1.5">
          {me.canReturn && (
            <button onClick={onReturn} className={small}>
              <Undo2 className="h-4 w-4" /> Return
            </button>
          )}
          <button onClick={() => onReport(false)} className={small}>
            X report
          </button>
          {me.canClose && (
            <button onClick={() => onReport(true)} className={small}>
              Close till
            </button>
          )}
        </div>
      )}
      <select value={st.paper} onChange={(e) => void t.patch({ paper: e.target.value as "A4" })} className="rounded-lg border border-slate-300 px-1.5 py-1.5" title="Receipt paper">
        <option value="A4">A4</option>
        <option value="80mm">80mm</option>
        <option value="58mm">58mm</option>
      </select>
      <a href="/app/pos" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" title="Leave the till">
        <LogOut className="h-4 w-4" />
      </a>
    </header>
  );
}

// ---------------------------------------------------------------- set up this device / open the till

function Setup({ t, me }: { t: T; me: Me }) {
  const c = t.st!.catalogue!;
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const inUse = !!c.till.deviceId && c.till.deviceId !== t.st!.deviceId;
  const go = async (takeOver: boolean) => {
    setBusy(true);
    setErr("");
    try {
      await t.bind(name || "Till device", takeOver);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mx-auto max-w-md p-6">
      <div className="rounded-xl bg-white p-6 shadow-sm">
        <h1 className="text-lg font-semibold">{t.moved ? "This till was moved to another device" : `Use this device as ${c.till.name}`}</h1>
        <p className="mt-1 text-sm text-slate-600">
          {t.moved
            ? "Another device is now this till. Sales made here are still being sent. A manager can move the till back."
            : "One device per till. This device will keep the prices and receipt numbers so it can sell without internet."}
        </p>
        <label className="mt-4 block text-sm font-medium">
          Name this device
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Front desk PC, Tunde's phone" className={`${input} mt-1`} />
        </label>
        {err && <p className="mt-3 text-sm text-rose-600">{err}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          {!inUse && !t.moved && (
            <button disabled={busy} onClick={() => go(false)} className={primary}>
              Set up this device
            </button>
          )}
          {(inUse || t.moved) &&
            (me.canClose ? (
              <button disabled={busy} onClick={() => go(true)} className={primary}>
                Move the till to this device
              </button>
            ) : (
              <p className="text-sm text-slate-600">This till is in use on another device. Ask a manager to move it here.</p>
            ))}
        </div>
      </div>
    </div>
  );
}

function OpenTill({ t }: { t: T }) {
  const [float, setFloat] = useState("");
  return (
    <div className="mx-auto max-w-md p-6">
      <form
        className="rounded-xl bg-white p-6 shadow-sm"
        onSubmit={(e) => {
          e.preventDefault();
          void t.openSession(kobo(float));
        }}
      >
        <h1 className="text-lg font-semibold">Open the till</h1>
        <p className="mt-1 text-sm text-slate-600">Count the cash in the drawer to start the day.</p>
        <label className="mt-4 block text-sm font-medium">
          Opening float (₦)
          <input autoFocus value={float} onChange={(e) => setFloat(e.target.value)} inputMode="decimal" placeholder="0.00" className={`${input} mt-1 text-lg`} />
        </label>
        <button className={`${primary} mt-4 w-full`}>Open till</button>
        <p className="mt-3 text-xs text-slate-500">Works offline. {numbersLeft(t.st!)} receipt numbers on this device.</p>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------- selling

function Sell({ t, cart, setCart, pay, me }: { t: T; cart: CartLine[]; setCart: (f: (c: CartLine[]) => CartLine[]) => void; pay: () => void; me: Me }) {
  const c = t.st!.catalogue!;
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState("");
  const [serialFor, setSerialFor] = useState<string | null>(null); // cart line key waiting for a serial
  const [scanning, setScanning] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const priced = priceSale(cart, c.settings);

  const inCart = (itemId: string) => new Set(cart.filter((l) => l.itemId === itemId && l.serial).map((l) => l.serial!));
  const freeSerials = (itemId: string) => (c.serials[itemId] ?? []).filter((s) => !inCart(itemId).has(s));

  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    return c.items.filter((i) => [i.name, i.sku, i.brand ?? "", i.barcode ?? "", i.category ?? ""].some((f) => f.toLowerCase().includes(s))).slice(0, 30);
  }, [q, c.items]);

  const add = (item: CatalogueItem, serial: string | null = null) => {
    setMsg("");
    setQ("");
    if (item.isSerialised) {
      if (serial && inCart(item.id).has(serial)) return setMsg(`${serial} is already on this bill.`);
      const key = uuid();
      setCart((cs) => [...cs, { key, itemId: item.id, name: item.name, sku: item.sku, unitPrice: item.price, qty: 1, discount: 0, serial, isSerialised: true, vatExempt: item.vatExempt, warrantyMonths: item.warrantyMonths }]);
      if (!serial) setSerialFor(key);
    } else {
      setCart((cs) => {
        const ex = cs.find((l) => l.itemId === item.id);
        if (ex) return cs.map((l) => (l === ex ? { ...l, qty: l.qty + 1 } : l));
        return [...cs, { key: uuid(), itemId: item.id, name: item.name, sku: item.sku, unitPrice: item.price, qty: 1, discount: 0, serial: null, isSerialised: false, vatExempt: item.vatExempt, warrantyMonths: item.warrantyMonths }];
      });
    }
    setTimeout(() => searchRef.current?.focus(), 0);
  };

  // A scanner types the code and presses Enter: barcode, SKU, or a unit's serial / IMEI.
  const enter = (code: string) => {
    const s = code.trim();
    if (!s) return;
    const lower = s.toLowerCase();
    const exact = c.items.find((i) => i.barcode?.toLowerCase() === lower || i.sku.toLowerCase() === lower);
    if (exact) return add(exact);
    const upper = s.toUpperCase();
    for (const [itemId, list] of Object.entries(c.serials))
      if (list.includes(upper)) {
        const item = c.items.find((i) => i.id === itemId);
        if (item) return add(item, upper);
      }
    if (results.length === 1) return add(results[0]);
    if (!results.length) setMsg(`Nothing found for "${s}".`);
  };

  const setLine = (key: string, p: Partial<CartLine>) => setCart((cs) => cs.map((l) => (l.key === key ? { ...l, ...p } : l)));
  const missingSerial = cart.some((l) => l.isSerialised && !l.serial);

  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)_minmax(0,1.1fr)] gap-2 p-2 sm:gap-3 sm:p-3 lg:grid-cols-[minmax(0,1fr)_420px] lg:grid-rows-[minmax(0,1fr)]">
      <section className="flex min-h-0 flex-col rounded-xl bg-white shadow-sm">
        <div className="flex gap-2 border-b border-slate-100 p-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
            <input
              ref={searchRef}
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  enter(q);
                }
              }}
              placeholder="Scan barcode or serial, or type to search"
              className={`${input} pl-10 text-lg`}
            />
          </div>
          {typeof window !== "undefined" && "BarcodeDetector" in window && (
            <button onClick={() => setScanning(true)} className={secondary} title="Scan with the camera">
              <Camera className="h-5 w-5" />
            </button>
          )}
        </div>
        {msg && <p className="px-4 pt-2 text-sm text-rose-600">{msg}</p>}
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {(q ? results : c.items.slice(0, 60)).map((i) => (
            <button key={i.id} onClick={() => add(i)} className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-indigo-50">
              <span className="min-w-0">
                <span className="block truncate font-medium">{i.name}</span>
                <span className="block truncate text-xs text-slate-500">
                  {i.sku}
                  {i.brand && ` · ${i.brand}`} · <span className={i.stock <= 0 ? "text-rose-600" : ""}>{i.stock} in stock</span>
                  {i.warrantyMonths > 0 && ` · ${i.warrantyMonths}m warranty`}
                </span>
              </span>
              <span className="whitespace-nowrap font-semibold tabular-nums">{naira(i.price)}</span>
            </button>
          ))}
          {q && !results.length && <p className="p-4 text-sm text-slate-500">No items match.</p>}
        </div>
      </section>

      <section className="flex min-h-0 flex-col rounded-xl bg-white shadow-sm">
        <div className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto">
          {cart.length === 0 && <p className="p-6 text-center text-slate-400">Scan or pick items to start a bill.</p>}
          {cart.map((l) => (
            <CartRow
              key={l.key}
              l={l}
              priced={priced.lines[cart.indexOf(l)]}
              serials={freeSerials(l.itemId)}
              onRecord={(c.serials[l.itemId] ?? []).includes(l.serial ?? "")}
              askSerial={serialFor === l.key}
              onSerial={(s) => {
                setLine(l.key, { serial: s });
                setSerialFor(null);
                setTimeout(() => searchRef.current?.focus(), 0);
              }}
              setLine={(p) => setLine(l.key, p)}
              remove={() => setCart((cs) => cs.filter((x) => x.key !== l.key))}
              maxPct={c.settings.maxDiscountPct}
              canDiscount={me.canDiscount}
            />
          ))}
        </div>
        <div className="space-y-1 border-t border-slate-200 p-4">
          {priced.discountTotal > 0 && <Line k="Discount" v={`-${naira(priced.discountTotal)}`} />}
          <Line k={`VAT ${c.settings.vatRatePct}%${c.settings.pricesIncludeVat ? " (included)" : ""}`} v={naira(priced.vatTotal)} />
          <div className="flex items-baseline justify-between pt-1 text-2xl font-bold">
            <span>Total</span>
            <span className="tabular-nums">{naira(priced.total)}</span>
          </div>
          <div className="flex gap-2 pt-2">
            <button disabled={!cart.length} onClick={() => setCart(() => [])} className={secondary}>
              Clear
            </button>
            <button disabled={!cart.length || missingSerial} onClick={pay} className={`${primary} flex-1 py-3 text-lg`}>
              {missingSerial ? "Pick the serial numbers" : `Pay ${naira(priced.total)}`}
            </button>
          </div>
        </div>
      </section>
      {scanning && (
        <CameraScan
          onCode={(code) => {
            setScanning(false);
            enter(code);
          }}
          close={() => setScanning(false)}
        />
      )}
    </div>
  );
}

function CartRow({ l, priced, serials, onRecord, askSerial, onSerial, setLine, remove, maxPct, canDiscount }: { l: CartLine; priced: { lineTotal: number }; serials: string[]; onRecord: boolean; askSerial: boolean; onSerial: (s: string) => void; setLine: (p: Partial<CartLine>) => void; remove: () => void; maxPct: number; canDiscount: boolean }) {
  const [disc, setDisc] = useState(false);
  const [d, setD] = useState("");
  const [serialText, setSerialText] = useState("");
  const pct = discountPct(l);
  return (
    <div className="p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-medium">{l.name}</div>
          <div className="text-xs text-slate-500">
            {naira(l.unitPrice)} each
            {l.discount > 0 && (
              <span className={pct > maxPct || !canDiscount ? "text-amber-700" : "text-emerald-700"}>
                {" "}
                · {naira(l.discount)} off ({pct.toFixed(1)}%){(pct > maxPct || !canDiscount) && " - needs approval"}
              </span>
            )}
          </div>
        </div>
        <div className="text-right font-semibold tabular-nums">{naira(priced.lineTotal)}</div>
      </div>
      {l.isSerialised && (
        <div className="mt-1.5">
          {l.serial && !askSerial ? (
            <button onClick={() => setLine({ serial: null })} className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs" title="Change serial">
              S/N {l.serial}
            </button>
          ) : (
            <form
              className="flex gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                if (serialText.trim()) onSerial(serialText.trim().toUpperCase());
              }}
            >
              <input autoFocus={askSerial} value={serialText} onChange={(e) => setSerialText(e.target.value)} list={`serials-${l.key}`} placeholder="Scan or pick the serial / IMEI" className={`${input} py-1 font-mono text-sm`} />
              <datalist id={`serials-${l.key}`}>
                {serials.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
              <button className={`${secondary} py-1`}>OK</button>
            </form>
          )}
          {l.serial && !onRecord && !askSerial && <div className="mt-1 text-xs text-amber-700">Not on this branch&apos;s stock list - check the unit.</div>}
        </div>
      )}
      <div className="mt-2 flex items-center gap-1.5">
        {!l.isSerialised && (
          <>
            <button onClick={() => (l.qty > 1 ? setLine({ qty: l.qty - 1 }) : remove())} className="rounded-lg border border-slate-200 p-1.5" aria-label="Less">
              <Minus className="h-4 w-4" />
            </button>
            <span className="w-8 text-center font-medium">{l.qty}</span>
            <button onClick={() => setLine({ qty: l.qty + 1 })} className="rounded-lg border border-slate-200 p-1.5" aria-label="More">
              <Plus className="h-4 w-4" />
            </button>
          </>
        )}
        <button onClick={() => setDisc(!disc)} className="ml-auto rounded-lg px-2 py-1 text-sm text-indigo-600 hover:bg-indigo-50">
          Discount
        </button>
        <button onClick={remove} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Remove">
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
      {disc && (
        <form
          className="mt-2 flex gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            const gross = l.unitPrice * l.qty;
            const v = d.trim().endsWith("%") ? Math.round((gross * Number(d.trim().slice(0, -1))) / 100) : kobo(d);
            setLine({ discount: Math.max(0, Math.min(gross, Number.isFinite(v) ? v : 0)) });
            setDisc(false);
          }}
        >
          <input autoFocus value={d} onChange={(e) => setD(e.target.value)} placeholder={`Amount (₦) or % - up to ${maxPct}% without approval`} className={`${input} py-1 text-sm`} />
          <button className={`${secondary} py-1`}>Apply</button>
        </form>
      )}
    </div>
  );
}

function Line({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between text-sm text-slate-600">
      <span>{k}</span>
      <span className="tabular-nums">{v}</span>
    </div>
  );
}

// Camera scanning where the browser can do it (Chrome on Android, desktop Chrome).
function CameraScan({ onCode, close }: { onCode: (c: string) => void; close: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval>;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (!video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        const Detector = (window as unknown as { BarcodeDetector: new () => { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
        const det = new Detector();
        timer = setInterval(async () => {
          if (!video.current) return;
          const found = await det.detect(video.current).catch(() => []);
          if (found[0]?.rawValue) onCode(found[0].rawValue);
        }, 300);
      } catch {
        setErr("The camera couldn't be opened. Allow camera access, or type the code.");
      }
    })();
    return () => {
      clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onCode]);
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/80 p-4">
      <video ref={video} className="max-h-[70vh] w-full max-w-lg rounded-xl" playsInline muted />
      {err && <p className="mt-3 text-white">{err}</p>}
      <button onClick={close} className={`${secondary} mt-4`}>
        Cancel
      </button>
    </div>
  );
}

// ---------------------------------------------------------------- paying

function PayDialog({ t, cart, me, cancel, done }: { t: T; cart: CartLine[]; me: Me; cancel: () => void; done: (r: LocalReceipt) => void }) {
  const c = t.st!.catalogue!;
  const priced = priceSale(cart, c.settings);
  const [pays, setPays] = useState<{ method: PaymentInput["method"]; amount: string; reference: string }[]>([{ method: "CASH", amount: (priced.total / 100).toFixed(2), reference: "" }]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [custom, setCustom] = useState<Record<string, string>>({});
  const [approver, setApprover] = useState("");
  const [pin, setPin] = useState("");
  const [approved, setApproved] = useState<{ id: string; name: string } | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const hasDiscount = priced.discountTotal > 0;
  const approval = hasDiscount && (!me.canDiscount || needsApproval(cart, c.settings.maxDiscountPct));
  const nonCash = pays.filter((p) => p.method !== "CASH").reduce((s, p) => s + kobo(p.amount), 0);
  const cashTendered = pays.filter((p) => p.method === "CASH").reduce((s, p) => s + kobo(p.amount), 0);
  const cashDue = Math.max(0, priced.total - nonCash);
  const change = Math.max(0, cashTendered - cashDue);
  const short = priced.total - nonCash - cashTendered;
  const warranty = cart.some((l) => l.serial && l.warrantyMonths > 0);

  const check = async () => {
    const a = c.approvers.find((x) => x.id === approver);
    if (!a) return setErr("Pick the manager approving.");
    if (!(await pinMatches(pin, a.salt, a.hash))) return setErr("Wrong PIN.");
    setApproved({ id: a.id, name: a.name });
    setErr("");
  };

  const finish = async () => {
    setErr("");
    if (short > 0) return setErr(`${naira(short)} still to pay.`);
    if (nonCash > priced.total) return setErr("Card / transfer amounts are more than the bill.");
    if (approval && !approved) return setErr("This discount needs a manager's approval.");
    if (phone && !/^\+?\d[\d\s-]{6,}$/.test(phone)) return setErr("Check the customer's phone number.");
    for (const f of c.saleFields) if (f.required && !custom[f.key]?.trim()) return setErr(`Enter ${f.label}.`);
    setBusy(true);
    try {
      const payments: PaymentInput[] = pays
        .map((p) => ({ method: p.method, amount: p.method === "CASH" ? Math.min(kobo(p.amount), cashDue) : kobo(p.amount), reference: p.reference || undefined }))
        .filter((p) => p.amount > 0);
      if (!payments.length) payments.push({ method: "CASH", amount: 0 });
      const values: Record<string, unknown> = {};
      for (const f of c.saleFields) if (custom[f.key]?.trim()) values[f.key] = f.type === "NUMBER" ? Number(custom[f.key]) : f.type === "YESNO" ? custom[f.key] === "yes" : custom[f.key].trim();
      const r = await t.recordSale({ lines: cart, payments, tendered: cashTendered, changeGiven: change, customer: name || phone ? { name: name.trim(), phone: phone.replace(/[\s-]/g, "") } : null, approvedBy: approved, custom: values, notes: "" });
      done(r);
    } catch (e) {
      setErr(errMsg(e));
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-slate-900/50 sm:items-center sm:p-4">
      <div className="max-h-dvh w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Payment</h2>
          <button onClick={cancel} aria-label="Back">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="mt-2 text-3xl font-bold tabular-nums">{naira(priced.total)}</div>

        <div className="mt-4 space-y-2">
          {pays.map((p, i) => (
            <div key={i} className="flex gap-2">
              <select value={p.method} onChange={(e) => setPays(pays.map((x, j) => (j === i ? { ...x, method: e.target.value as PaymentInput["method"] } : x)))} className={`${input} w-36`}>
                {(["CASH", "CARD", "TRANSFER", "OTHER"] as const).map((m) => (
                  <option key={m} value={m}>
                    {methodLabel(m)}
                  </option>
                ))}
              </select>
              <input value={p.amount} onChange={(e) => setPays(pays.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} inputMode="decimal" className={`${input} text-right tabular-nums`} aria-label="Amount" />
              {p.method !== "CASH" && <input value={p.reference} onChange={(e) => setPays(pays.map((x, j) => (j === i ? { ...x, reference: e.target.value } : x)))} placeholder="Ref." className={`${input} w-28`} />}
              {pays.length > 1 && (
                <button onClick={() => setPays(pays.filter((_, j) => j !== i))} className="px-1 text-slate-400" aria-label="Remove payment">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
          <button
            onClick={() => {
              const rest = Math.max(0, priced.total - pays.reduce((s, p) => s + kobo(p.amount), 0));
              setPays([...pays, { method: "CARD", amount: (rest / 100).toFixed(2), reference: "" }]);
            }}
            className="text-sm text-indigo-600"
          >
            + Split the payment
          </button>
        </div>
        <div className="mt-2 flex justify-between text-lg">
          <span>{short > 0 ? "Still to pay" : "Change"}</span>
          <span className={`font-semibold tabular-nums ${short > 0 ? "text-rose-600" : "text-emerald-700"}`}>{naira(short > 0 ? short : change)}</span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Customer name" className={input} />
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" inputMode="tel" className={input} />
        </div>
        {warranty && !phone && <p className="mt-1 text-xs text-amber-700">Take the customer&apos;s phone number for the warranty.</p>}

        {c.saleFields.length > 0 && (
          <div className="mt-3 grid grid-cols-2 gap-2">
            {c.saleFields.map((f) =>
              f.type === "CHOICE" || f.type === "YESNO" ? (
                <select key={f.key} value={custom[f.key] ?? ""} onChange={(e) => setCustom({ ...custom, [f.key]: e.target.value })} className={input}>
                  <option value="">{f.label}</option>
                  {(f.type === "YESNO" ? ["yes", "no"] : f.options).map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              ) : (
                <input key={f.key} value={custom[f.key] ?? ""} onChange={(e) => setCustom({ ...custom, [f.key]: e.target.value })} type={f.type === "DATE" ? "date" : "text"} placeholder={f.label} className={input} />
              ),
            )}
          </div>
        )}

        {approval && (
          <div className="mt-4 rounded-lg bg-amber-50 p-3">
            {approved ? (
              <p className="text-sm text-emerald-700">Discount approved by {approved.name}.</p>
            ) : c.approvers.length === 0 ? (
              <p className="text-sm text-amber-800">This discount needs approval, but no manager has set an approval PIN yet (My approval PIN in the back office).</p>
            ) : (
              <>
                <p className="text-sm font-medium text-amber-900">Discount above {c.settings.maxDiscountPct}% - a manager must approve</p>
                <div className="mt-2 flex gap-2">
                  <select value={approver} onChange={(e) => setApprover(e.target.value)} className={input}>
                    <option value="">Manager</option>
                    {c.approvers.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                  <input value={pin} onChange={(e) => setPin(e.target.value)} type="password" inputMode="numeric" placeholder="PIN" className={`${input} w-28`} />
                  <button onClick={() => void check()} className={secondary}>
                    Approve
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {err && <p className="mt-3 text-sm text-rose-600">{err}</p>}
        <button disabled={busy} onClick={() => void finish()} className={`${primary} mt-4 w-full py-3 text-lg`}>
          Complete sale
        </button>
      </div>
    </div>
  );
}

function ReceiptDialog({ r, t, next }: { r: LocalReceipt; t: T; next: () => void }) {
  const st = t.st!;
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Enter" && next();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [next]);
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="flex max-h-[92dvh] w-full max-w-3xl flex-col rounded-2xl bg-white shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 p-4">
          <div>
            <div className="font-semibold">{r.kind === "RETURN" ? "Refund done" : "Sale complete"} · {r.receiptNo}</div>
            {r.changeGiven > 0 && <div className="text-2xl font-bold text-emerald-700">Change {naira(r.changeGiven)}</div>}
          </div>
          <div className="flex gap-2">
            <button onClick={() => window.print()} className={secondary}>
              <Printer className="h-4 w-4" /> Print
            </button>
            <button autoFocus onClick={next} className={primary}>
              New sale
            </button>
          </div>
        </div>
        <div className="overflow-y-auto bg-slate-50 p-4">
          <div id="print-area" className="bg-white p-4">
            <Receipt r={r} c={st.catalogue!} paper={st.paper} />
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- returns

type Found = { id: string; receiptNo: string; soldAt: string; customerName: string | null; customerPhone: string | null; payments: { method: PaymentInput["method"]; amount: number }[]; lines: { id: string; itemId: string; name: string; serial: string | null; qty: number; returnable: number; lineTotal: number; vatAmount: number; matched: boolean }[] };

function ReturnScreen({ t, done }: { t: T; me: Me; done: (r: LocalReceipt | null) => void }) {
  const [q, setQ] = useState("");
  const [sale, setSale] = useState<Found | null>(null);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [reason, setReason] = useState("");
  const [method, setMethod] = useState<PaymentInput["method"]>("CASH");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const find = async () => {
    setErr("");
    setBusy(true);
    try {
      const r = await t.call<{ sale: Found }>(`/api/pos/lookup?tillId=${t.st!.catalogue!.till.id}&q=${encodeURIComponent(q.trim())}`);
      setSale(r.sale);
      // Refund the way the customer paid (the largest part of it); the cashier can change it.
      setMethod([...r.sale.payments].sort((a, b) => b.amount - a.amount)[0]?.method ?? "CASH");
      setQty(Object.fromEntries(r.sale.lines.map((l) => [l.id, l.matched && l.returnable ? 1 : 0])));
    } catch (e) {
      setErr(e instanceof Offline ? "Returns need a connection to find the original sale. Try again when the internet is back." : errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const chosen = sale?.lines.filter((l) => (qty[l.id] ?? 0) > 0) ?? [];
  const total = chosen.reduce((s, l) => s + refundShare(l.qty, l.lineTotal, l.vatAmount, qty[l.id]).lineTotal, 0);
  const submit = async () => {
    if (!sale || !chosen.length) return setErr("Pick what is coming back.");
    if (reason.trim().length < 2) return setErr("Say why it is being returned.");
    setBusy(true);
    try {
      const r = await t.recordReturn({
        original: sale,
        lines: chosen.map((l) => ({ id: l.id, itemId: l.itemId, name: l.name, serial: l.serial, soldQty: l.qty, qty: qty[l.id], lineTotal: l.lineTotal, vatAmount: l.vatAmount })),
        method,
        reason: reason.trim(),
      });
      done(r);
    } catch (e) {
      setErr(errMsg(e));
      setBusy(false);
    }
  };
  return (
    <div className="mx-auto max-w-2xl p-4">
      <div className="rounded-xl bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-semibold">Return / refund</h1>
          <button onClick={() => done(null)} className={secondary}>
            Back to selling
          </button>
        </div>
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void find();
          }}
        >
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Scan the unit's serial / IMEI, or the receipt number" className={`${input} font-mono`} />
          <button disabled={busy} className={primary}>
            Find
          </button>
        </form>
        {sale && (
          <div className="mt-4">
            <p className="text-sm text-slate-600">
              Receipt <b>{sale.receiptNo}</b> · {new Date(sale.soldAt).toLocaleDateString("en-GB")}
              {sale.customerName && ` · ${sale.customerName}`} {sale.customerPhone && `(${sale.customerPhone})`}
            </p>
            <div className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
              {sale.lines.map((l) => (
                <div key={l.id} className={`flex items-center justify-between gap-3 p-3 ${l.matched ? "bg-indigo-50" : ""}`}>
                  <div className="min-w-0">
                    <div className="font-medium">{l.name}</div>
                    <div className="text-xs text-slate-500">
                      {l.serial && <span className="font-mono">S/N {l.serial} · </span>}
                      {l.qty} sold for {naira(l.lineTotal)}
                      {l.returnable < l.qty && ` · ${l.qty - l.returnable} already returned`}
                    </div>
                  </div>
                  {l.returnable > 0 ? (
                    <select value={qty[l.id] ?? 0} onChange={(e) => setQty({ ...qty, [l.id]: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-2 py-1">
                      {Array.from({ length: l.returnable + 1 }, (_, n) => (
                        <option key={n} value={n}>
                          {n === 0 ? "Keep" : `Return ${n}`}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-xs text-slate-400">Returned</span>
                  )}
                </div>
              ))}
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (faulty, wrong item…)" className={input} />
              <select value={method} onChange={(e) => setMethod(e.target.value as PaymentInput["method"])} className={input}>
                {(["CASH", "TRANSFER", "CARD", "OTHER"] as const).map((m) => (
                  <option key={m} value={m}>
                    Refund by {methodLabel(m).toLowerCase()}
                  </option>
                ))}
              </select>
            </div>
            <button disabled={busy || !chosen.length} onClick={() => void submit()} className={`${primary} mt-3 w-full py-3`}>
              Refund {naira(total)}
            </button>
          </div>
        )}
        {err && <p className="mt-3 text-sm text-rose-600">{err}</p>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- X report / day end

type Summary = { salesCount: number; returnsCount: number; salesTotal: number; refundsTotal: number; net: number; discounts: number; vat: number; flagged: number; byMethod: Record<string, { sales: number; refunds: number }>; expectedCash: number; countedCash?: number; variance?: number };

function Report({ t, close, back }: { t: T; close: boolean; back: () => void }) {
  const st = t.st!;
  const c = st.catalogue!;
  const [session] = useState(st.session!); // kept after the close
  const [sum, setSum] = useState<Summary | null>(null);
  const [local, setLocal] = useState<LocalReceipt[]>([]);
  const [counted, setCounted] = useState("");
  const [notes, setNotes] = useState("");
  const [err, setErr] = useState("");
  const [closed, setClosed] = useState<Summary | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void t.sessionReceipts().then(setLocal);
    void (async () => {
      try {
        await t.sync();
        setSum(await t.call<Summary>(`/api/pos/session?id=${session.id}`));
      } catch (e) {
        setErr(e instanceof Offline ? "Offline: showing this device's own figures. The day-end close needs a connection." : errMsg(e));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Without the server: this device's receipts are the whole session (one device per till).
  const fallback: Summary = useMemo(() => {
    const byMethod: Summary["byMethod"] = {};
    let salesCount = 0, returnsCount = 0, salesTotal = 0, refundsTotal = 0, discounts = 0, vat = 0;
    for (const r of local) {
      const sale = r.kind === "SALE";
      if (sale) {
        salesCount++;
        salesTotal += r.total;
        discounts += r.discountTotal;
        vat += r.vatTotal;
      } else {
        returnsCount++;
        refundsTotal += r.total;
        vat -= r.vatTotal;
      }
      for (const p of r.payments) {
        const m = (byMethod[p.method] ??= { sales: 0, refunds: 0 });
        if (sale) m.sales += p.amount;
        else m.refunds += p.amount;
      }
    }
    const cash = byMethod.CASH ?? { sales: 0, refunds: 0 };
    return { salesCount, returnsCount, salesTotal, refundsTotal, net: salesTotal - refundsTotal, discounts, vat, flagged: 0, byMethod, expectedCash: session.openingFloat + cash.sales - cash.refunds };
  }, [local, session.openingFloat]);
  const s = closed ?? sum ?? fallback;

  const doClose = async () => {
    setErr("");
    if (!Number.isFinite(nairaToKobo(counted)) || kobo(counted) < 0) return setErr("Enter the cash counted, e.g. 45000.");
    setBusy(true);
    try {
      setClosed((await t.closeSession(kobo(counted), notes)) as unknown as Summary);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl overflow-y-auto p-4" style={{ maxHeight: "100%" }}>
      <div className="rounded-xl bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-2 print:hidden">
          <h1 className="text-lg font-semibold">{closed ? "Till closed" : close ? "Close the till" : "X report (till so far)"}</h1>
          <div className="flex gap-2">
            <button onClick={() => window.print()} className={secondary}>
              <Printer className="h-4 w-4" /> Print
            </button>
            {!closed && (
              <button onClick={back} className={secondary}>
                Back
              </button>
            )}
          </div>
        </div>
        <div id="print-area" className="mt-3 text-sm">
          <div className="font-semibold">
            {c.business.appName} · {c.till.branchName} · Till {c.till.code}
          </div>
          <div className="text-slate-600">
            {closed ? "Z report (day end)" : "X report"} · opened {new Date(session.openedAt).toLocaleString("en-GB")} by {session.openedByName} · printed {new Date().toLocaleString("en-GB")}
          </div>
          <table className="mt-3 w-full">
            <tbody className="divide-y divide-slate-100">
              <R k={`Sales (${s.salesCount})`} v={naira(s.salesTotal)} />
              <R k={`Refunds (${s.returnsCount})`} v={`-${naira(s.refundsTotal)}`} />
              <R k="Net takings" v={naira(s.net)} bold />
              <R k="Discounts given" v={naira(s.discounts)} />
              <R k="VAT in net takings" v={naira(s.vat)} />
              {Object.entries(s.byMethod).map(([m, v]) => (
                <R key={m} k={methodLabel(m)} v={`${naira(v.sales)}${v.refunds ? ` (refunds ${naira(v.refunds)})` : ""}`} />
              ))}
              <R k="Opening float" v={naira(session.openingFloat)} />
              <R k="Cash expected in drawer" v={naira(s.expectedCash)} bold />
              {s.countedCash !== undefined && <R k="Cash counted" v={naira(s.countedCash)} />}
              {s.variance !== undefined && <R k={s.variance < 0 ? "Cash short" : "Cash over"} v={naira(Math.abs(s.variance))} bold />}
              {s.flagged > 0 && <R k="Sales flagged for checking" v={String(s.flagged)} />}
            </tbody>
          </table>
        </div>
        {close && !closed && (
          <div className="mt-4 space-y-2 border-t border-slate-100 pt-4 print:hidden">
            <label className="block text-sm font-medium">
              Cash counted in the drawer (₦)
              <input value={counted} onChange={(e) => setCounted(e.target.value)} inputMode="decimal" className={`${input} mt-1 text-lg`} />
            </label>
            {counted && <p className="text-sm">{kobo(counted) - s.expectedCash === 0 ? "Balances." : `${kobo(counted) < s.expectedCash ? "Short" : "Over"} by ${naira(Math.abs(kobo(counted) - s.expectedCash))}`}</p>}
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes (optional)" className={input} />
            <button disabled={busy || !counted} onClick={() => void doClose()} className={`${primary} w-full py-3`}>
              Close till for the day
            </button>
          </div>
        )}
        {closed && (
          <button onClick={back} className={`${primary} mt-4 w-full print:hidden`}>
            Done
          </button>
        )}
        {err && <p className="mt-3 text-sm text-amber-700">{err}</p>}
        {!t.online && (
          <button onClick={() => void t.sync()} className={`${secondary} mt-3`}>
            <RefreshCw className="h-4 w-4" /> Try again
          </button>
        )}
      </div>
    </div>
  );
}

function R({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return (
    <tr className={bold ? "font-semibold" : ""}>
      <td className="py-1.5">{k}</td>
      <td className="py-1.5 text-right tabular-nums">{v}</td>
    </tr>
  );
}
