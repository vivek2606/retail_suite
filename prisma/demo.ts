import bcrypt from "bcryptjs";
import { platformTx, tenantTx } from "../src/lib/db";
import { createTenant } from "../src/lib/provision";
import { finishTransfer, postCount, receiveGoods, recordCount, sendTransfer, startCount } from "../src/lib/inventory/stock";
import { applyEvent, closeSession, sessionSummary } from "../src/lib/pos/server";
import { formatReceiptNo, priceSale } from "../src/lib/pos/pricing";
import { hashPin } from "../src/lib/pos/pin";
import { fromKobo, toKobo } from "../src/lib/money";
import type { SaleEvent } from "../src/lib/pos/events";

// The demo client: a small electronics and appliance chain in Lagos and
// Abuja with three weeks of trading. Everything goes through the real
// business logic (goods received, transfers, tills, day-end close), so
// stock, serials, warranties and cash all add up.
//
//   npm run db:demo        rebuild the demo client from scratch
//
// Sign in: workspace "demo", e.g. owner@demo.test / password123.

const SLUG = "demo";
const PASSWORD = "password123";
const DAYS = 21;

// Same numbers every time.
let seed = 20261208;
const rand = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];
const between = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
const naira = (n: number) => Math.round(n * 100); // to kobo

const BRANCHES = [
  { code: "HQ", name: "Head office & warehouse", address: "14 Oba Akran Avenue, Ikeja, Lagos", phone: "0201 555 0100", isWarehouse: true },
  { code: "IKJ", name: "Ikeja - Allen Avenue", address: "52 Allen Avenue, Ikeja, Lagos", phone: "0201 555 0110" },
  { code: "LKI", name: "Lekki - Admiralty Way", address: "9 Admiralty Way, Lekki Phase 1, Lagos", phone: "0201 555 0120" },
  { code: "ABJ", name: "Abuja - Wuse 2", address: "21 Aminu Kano Crescent, Wuse 2, Abuja", phone: "0209 555 0130" },
];

const SUPPLIERS = [
  { name: "Samsung Electronics West Africa", phone: "0201 555 0201", officer: "Ngozi Eze" },
  { name: "LG Electronics Nigeria", phone: "0201 555 0202", officer: "Femi Adeyemi" },
  { name: "Hisense Nigeria", phone: "0201 555 0203", officer: "Halima Musa" },
  { name: "Transsion Distribution (Tecno, Infinix, itel)", phone: "0201 555 0204", officer: "Kunle Ojo" },
  { name: "Oraimo Accessories Nigeria", phone: "0201 555 0205", officer: "Grace Okon" },
];

type ItemDef = { sku: string; name: string; brand: string; category: string; price: number; cost: number; serial?: string; warranty?: number; colour?: string; supplier: number; qty: number; reorder?: number; barcode?: string };
const ITEMS: ItemDef[] = [
  { sku: "TEC-SP30-128", name: "Tecno Spark 30 128GB", brand: "Tecno", category: "Phones", price: 215000, cost: 181500, serial: "35", warranty: 12, colour: "Black", supplier: 3, qty: 40, reorder: 8 },
  { sku: "INF-HOT50-128", name: "Infinix Hot 50 128GB", brand: "Infinix", category: "Phones", price: 199000, cost: 168000, serial: "35", warranty: 12, colour: "Blue", supplier: 3, qty: 36, reorder: 8 },
  { sku: "SAM-A16-128", name: "Samsung Galaxy A16 128GB", brand: "Samsung", category: "Phones", price: 289000, cost: 247000, serial: "35", warranty: 12, colour: "Black", supplier: 0, qty: 30, reorder: 6 },
  { sku: "SAM-A56-256", name: "Samsung Galaxy A56 256GB", brand: "Samsung", category: "Phones", price: 699000, cost: 612000, serial: "35", warranty: 12, colour: "Silver", supplier: 0, qty: 14, reorder: 3 },
  { sku: "HIS-43A4", name: "Hisense 43\" Smart TV", brand: "Hisense", category: "TVs", price: 395000, cost: 331000, serial: "HS43", warranty: 24, supplier: 2, qty: 18, reorder: 4 },
  { sku: "LG-55UR75", name: "LG 55\" 4K UHD Smart TV", brand: "LG", category: "TVs", price: 890000, cost: 768000, serial: "LG55", warranty: 24, supplier: 1, qty: 10, reorder: 2 },
  { sku: "SAM-65CU7", name: "Samsung 65\" Crystal UHD TV", brand: "Samsung", category: "TVs", price: 1450000, cost: 1262000, serial: "SM65", warranty: 24, supplier: 0, qty: 6, reorder: 2 },
  { sku: "LG-FR312", name: "LG 312L Double-Door Fridge", brand: "LG", category: "Fridges & freezers", price: 985000, cost: 851000, serial: "LGR3", warranty: 24, colour: "Silver", supplier: 1, qty: 8, reorder: 2 },
  { sku: "HIS-CF200", name: "Hisense 200L Chest Freezer", brand: "Hisense", category: "Fridges & freezers", price: 465000, cost: 398000, serial: "HCF2", warranty: 24, colour: "White", supplier: 2, qty: 10, reorder: 2 },
  { sku: "SAM-WW70", name: "Samsung 7kg Front-Load Washer", brand: "Samsung", category: "Washing machines", price: 780000, cost: 671000, serial: "SWW7", warranty: 24, colour: "White", supplier: 0, qty: 7, reorder: 2 },
  { sku: "HIS-AC15", name: "Hisense 1.5HP Split Air Conditioner", brand: "Hisense", category: "Air conditioners", price: 545000, cost: 468000, serial: "HAC1", warranty: 24, colour: "White", supplier: 2, qty: 12, reorder: 3 },
  { sku: "ORA-PB20K", name: "Oraimo 20,000mAh Power Bank", brand: "Oraimo", category: "Accessories", price: 24500, cost: 17800, supplier: 4, qty: 120, reorder: 20, barcode: "6941059600011" },
  { sku: "ORA-FPODS", name: "Oraimo FreePods Lite Earbuds", brand: "Oraimo", category: "Accessories", price: 32000, cost: 23500, supplier: 4, qty: 90, reorder: 15, barcode: "6941059600028" },
  { sku: "ORA-USBC", name: "Oraimo USB-C Fast Charging Cable", brand: "Oraimo", category: "Accessories", price: 4500, cost: 2600, supplier: 4, qty: 300, reorder: 40, barcode: "6941059600035" },
  { sku: "ORA-CHG25", name: "Oraimo 25W Fast Charger", brand: "Oraimo", category: "Accessories", price: 12500, cost: 8400, supplier: 4, qty: 160, reorder: 25, barcode: "6941059600042" },
  { sku: "ACC-SURGE", name: "Surge Protector, 4-Way", brand: "Generic", category: "Accessories", price: 18000, cost: 11200, supplier: 4, qty: 80, reorder: 15, barcode: "6150000010015" },
  { sku: "ACC-HDMI2", name: "HDMI Cable 2m", brand: "Generic", category: "Accessories", price: 7500, cost: 3900, supplier: 4, qty: 120, reorder: 20, barcode: "6150000010022" },
  { sku: "ACC-TVBRK", name: "TV Wall Bracket 32-65\"", brand: "Generic", category: "Accessories", price: 22000, cost: 13500, supplier: 4, qty: 50, reorder: 10, barcode: "6150000010039" },
  { sku: "ACC-STAB", name: "Voltage Stabiliser 5kVA", brand: "Generic", category: "Accessories", price: 96000, cost: 74000, supplier: 4, qty: 25, reorder: 5, barcode: "6150000010046" },
];

const FIRST = ["Adaeze", "Babatunde", "Chiamaka", "Danjuma", "Efosa", "Folake", "Gbenga", "Hauwa", "Ifeanyi", "Jumoke", "Kelechi", "Lami", "Musa", "Nkechi", "Obinna", "Precious", "Rasheed", "Simi", "Tobi", "Uche", "Yewande", "Zainab", "Bisi", "Segun"];
const LAST = ["Okafor", "Adeyemi", "Bello", "Eze", "Ogunleye", "Ibrahim", "Nwosu", "Abubakar", "Olawale", "Okon", "Balogun", "Chukwu", "Danladi", "Afolabi", "Usman", "Onyeka"];

const ALL_TABLES = [
  "Payment", "SaleLine", "Sale", "TillSession", "Customer", "Till", "ApprovalPin",
  "StockCountLine", "StockCount", "TransferLine", "Transfer", "GoodsReceiptLine", "GoodsReceipt", "PurchaseOrderLine", "PurchaseOrder",
  "StockMove", "SerialUnit", "StockLevel", "Item", "Supplier", "DocCounter",
  "AuditLog", "CustomFieldDef", "UserBranch", "User", "Role", "Branch", "TenantModule",
];

export async function buildDemo(log: (s: string) => void = console.log) {
  // Start clean.
  await platformTx(async (tx) => {
    const old = await tx.tenant.findUnique({ where: { slug: SLUG } });
    if (!old) return;
    for (const t of ALL_TABLES) await tx.$executeRawUnsafe(`DELETE FROM "${t}" WHERE "tenantId" = $1`, old.id);
    await tx.tenant.delete({ where: { id: old.id } });
  });

  const tenant = await createTenant(
    { name: "Demo Electronics Ltd", slug: SLUG, appName: "Demo Electronics", primaryColor: "#0f766e", plan: "Demo", modules: ["pos", "inventory", "analytics"], ownerName: "Bola Adebayo", ownerEmail: "owner@demo.test", ownerPassword: PASSWORD },
    "seed",
  );
  const T = tenant.id;
  const tx = <R,>(fn: Parameters<typeof tenantTx<R>>[1]) => tenantTx(T, fn);

  // ---- settings, branches, people
  const branches = await tx(async (db) => {
    await db.tenant.update({ where: { id: T }, data: { settings: { receiptFooter: "Thank you for shopping with us! Goods sold in good condition. Returns within 7 days with this receipt. Warranty by serial number.", maxDiscountPctWithoutApproval: 5 } } });
    const hq = await db.branch.findFirstOrThrow({ where: { code: "HQ" } });
    await db.branch.update({ where: { id: hq.id }, data: BRANCHES[0] });
    const out = { HQ: hq.id } as Record<string, string>;
    for (const b of BRANCHES.slice(1)) out[b.code] = (await db.branch.create({ data: { tenantId: T, ...b } })).id;
    return out;
  });
  const hash = await bcrypt.hash(PASSWORD, 10);
  const people = await tx(async (db) => {
    const role = async (name: string) => (await db.role.findFirstOrThrow({ where: { name } })).id;
    const owner = await db.user.findFirstOrThrow();
    const add = async (name: string, email: string, roleName: string, branch?: string) => {
      const u = await db.user.create({ data: { tenantId: T, name, email, passwordHash: hash, roleId: await role(roleName), allBranches: !branch, phone: `080${between(10000000, 99999999)}` } });
      if (branch) await db.userBranch.create({ data: { tenantId: T, userId: u.id, branchId: branches[branch] } });
      return u;
    };
    const p = {
      owner,
      mgrIKJ: await add("Chidi Okafor", "chidi@demo.test", "Branch manager", "IKJ"),
      mgrLKI: await add("Funmi Adeleke", "funmi@demo.test", "Branch manager", "LKI"),
      mgrABJ: await add("Ibrahim Sani", "ibrahim@demo.test", "Branch manager", "ABJ"),
      cashIKJ: await add("Aisha Bello", "aisha@demo.test", "Cashier", "IKJ"),
      cashIKJ2: await add("Tunde Bakare", "tunde@demo.test", "Cashier", "IKJ"),
      cashLKI: await add("Blessing Udo", "blessing@demo.test", "Cashier", "LKI"),
      cashABJ: await add("Yusuf Garba", "yusuf@demo.test", "Cashier", "ABJ"),
      store: await add("Emeka Obi", "emeka@demo.test", "Storekeeper", "HQ"),
      acct: await add("Kemi Ogunbiyi", "kemi@demo.test", "Accountant"),
    };
    // Approval PINs for the owner and managers.
    for (const [u, pin] of [[p.owner, "246810"], [p.mgrIKJ, "135790"], [p.mgrLKI, "135790"], [p.mgrABJ, "135790"]] as const) await db.approvalPin.create({ data: { tenantId: T, userId: u.id, ...hashPin(pin) } });
    // Custom fields: configured, not coded.
    await db.customFieldDef.createMany({
      data: [
        { tenantId: T, entity: "ITEM", key: "colour", label: "Colour", type: "CHOICE", options: ["Black", "White", "Silver", "Blue"], sortOrder: 0 },
        { tenantId: T, entity: "ITEM", key: "countryOfOrigin", label: "Country of origin", type: "TEXT", options: [], sortOrder: 1 },
        { tenantId: T, entity: "SALE", key: "howDidYouHear", label: "How did you hear about us", type: "CHOICE", options: ["Walk-in", "Instagram", "Referral", "Radio"], sortOrder: 0 },
        { tenantId: T, entity: "SUPPLIER", key: "accountOfficer", label: "Account officer", type: "TEXT", options: [], sortOrder: 0 },
      ],
    });
    return p;
  });
  log("Demo: branches, 10 users, PINs, custom fields");

  // ---- suppliers and items
  const { suppliers, items } = await tx(async (db) => {
    const suppliers = [];
    for (const s of SUPPLIERS) suppliers.push(await db.supplier.create({ data: { tenantId: T, name: s.name, phone: s.phone, email: `orders@${s.name.split(" ")[0].toLowerCase()}.example`, custom: { accountOfficer: s.officer } } }));
    const items = [];
    for (const i of ITEMS)
      items.push({
        def: i,
        row: await db.item.create({
          data: { tenantId: T, sku: i.sku, barcode: i.barcode ?? null, name: i.name, brand: i.brand, category: i.category, isSerialised: !!i.serial, warrantyMonths: i.warranty ?? 0, sellPrice: i.price.toFixed(2), reorderLevel: i.reorder ?? 0, custom: { ...(i.colour ? { colour: i.colour } : {}), countryOfOrigin: i.brand === "Generic" ? "China" : i.brand === "Hisense" || i.brand === "Oraimo" ? "China" : "Korea" } },
        }),
      });
    return { suppliers, items };
  });

  // ---- 4 weeks ago: goods arrive at the warehouse (two deliveries at slightly different costs)
  const actor = { tenantId: T, userName: people.store.name };
  let serialNo = 0;
  const makeSerial = (prefix: string) => (prefix === "35" ? `35${String(870000000000 + ++serialNo * 7919).padStart(13, "0")}` : `${prefix}${new Date().getFullYear() % 100}${String(++serialNo).padStart(6, "0")}`);
  for (const [round, share, costFactor] of [[1, 0.6, 1], [2, 0.4, 1.03]] as const) {
    for (const [si, s] of suppliers.entries()) {
      const lines = items
        .filter((i) => i.def.supplier === si)
        .map((i) => {
          const qty = Math.max(1, Math.round(i.def.qty * share * 2));
          return { itemId: i.row.id, qty, unitCost: naira(i.def.cost * costFactor), serials: i.def.serial ? Array.from({ length: qty }, () => makeSerial(i.def.serial!)) : [] };
        });
      // The second Samsung delivery came in against a purchase order.
      if (round === 2 && si === 0) {
        const po = await tx(async (db) => {
          const { nextDocNo } = await import("../src/lib/docno");
          return db.purchaseOrder.create({
            data: { tenantId: T, number: await nextDocNo(db, T, "purchaseOrder"), supplierId: s.id, branchId: branches.HQ, status: "ORDERED", createdBy: people.owner.name, lines: { create: lines.map((l) => ({ tenantId: T, itemId: l.itemId, qtyOrdered: l.qty, unitCost: fromKobo(l.unitCost) })) } },
          });
        });
        await tx((db) => receiveGoods(db, actor, { supplierId: s.id, branchId: branches.HQ, orderId: po.id, supplierInvoice: `SEWA-INV-${between(10000, 99999)}`, lines }));
      } else await tx((db) => receiveGoods(db, actor, { supplierId: s.id, branchId: branches.HQ, supplierInvoice: `INV-${between(10000, 99999)}`, lines }));
    }
  }
  log("Demo: goods received at the warehouse");

  // ---- stock out to the shops
  const shops = ["IKJ", "LKI", "ABJ"] as const;
  const shopShare = { IKJ: 0.38, LKI: 0.3, ABJ: 0.22 };
  const target = (i: (typeof items)[number], shop: (typeof shops)[number]) => Math.max(1, Math.floor(i.def.qty * 2 * shopShare[shop]));
  for (const shop of shops) {
    const lines: { itemId: string; qty: number; serials: string[] }[] = [];
    for (const i of items) {
      const want = target(i, shop);
      if (i.row.isSerialised) {
        const units = await tx((db) => db.serialUnit.findMany({ where: { itemId: i.row.id, branchId: branches.HQ, status: "IN_STOCK" }, take: want, orderBy: { serial: "asc" } }));
        if (units.length) lines.push({ itemId: i.row.id, qty: units.length, serials: units.map((u) => u.serial) });
      } else lines.push({ itemId: i.row.id, qty: want, serials: [] });
    }
    const t = await tx((db) => sendTransfer(db, actor, { fromBranchId: branches.HQ, toBranchId: branches[shop], notes: `Opening stock for ${shop}. Driver: Sunday, van KJA-482-XY`, lines }));
    await tx((db) => finishTransfer(db, { tenantId: T, userName: "Branch manager" }, t.id, "receive"));
  }
  log("Demo: stock transferred to the shops");

  // Weekly: what the shops sold is re-ordered and sent back out to them.
  let deliveries = 0;
  const restock = async () => {
    const levels = await tx((db) => db.stockLevel.findMany());
    const at = (itemId: string, code: string) => levels.find((l) => l.itemId === itemId && l.branchId === branches[code])?.qty ?? 0;
    const short = new Map<string, Record<string, number>>();
    for (const i of items) for (const shop of shops) {
      const gap = target(i, shop) - at(i.row.id, shop);
      if (gap > 0) short.set(i.row.id, { ...(short.get(i.row.id) ?? {}), [shop]: gap });
    }
    for (const [si, s] of suppliers.entries()) {
      const lines = items
        .filter((i) => i.def.supplier === si && short.has(i.row.id))
        .map((i) => {
          const need = Object.values(short.get(i.row.id)!).reduce((a, b) => a + b, 0) - at(i.row.id, "HQ");
          return { i, qty: Math.max(0, need + 2) };
        })
        .filter((l) => l.qty > 0)
        .map(({ i, qty }) => ({ itemId: i.row.id, qty, unitCost: naira(i.def.cost * (1 + 0.01 * (deliveries % 3))), serials: i.def.serial ? Array.from({ length: qty }, () => makeSerial(i.def.serial!)) : [] }));
      if (lines.length) await tx((db) => receiveGoods(db, actor, { supplierId: s.id, branchId: branches.HQ, supplierInvoice: `INV-${between(10000, 99999)}`, lines }));
    }
    deliveries++;
    for (const shop of shops) {
      const lines: { itemId: string; qty: number; serials: string[] }[] = [];
      for (const i of items) {
        const gap = short.get(i.row.id)?.[shop] ?? 0;
        if (!gap) continue;
        if (i.row.isSerialised) {
          const units = await tx((db) => db.serialUnit.findMany({ where: { itemId: i.row.id, branchId: branches.HQ, status: "IN_STOCK" }, take: gap, orderBy: { serial: "asc" } }));
          if (units.length) lines.push({ itemId: i.row.id, qty: units.length, serials: units.map((u) => u.serial) });
        } else lines.push({ itemId: i.row.id, qty: gap, serials: [] });
      }
      if (!lines.length) continue;
      const t = await tx((db) => sendTransfer(db, actor, { fromBranchId: branches.HQ, toBranchId: branches[shop], notes: "Weekly top-up", lines }));
      await tx((db) => finishTransfer(db, { tenantId: T, userName: "Branch manager" }, t.id, "receive"));
    }
  };

  // ---- tills
  const tills = await tx(async (db) => ({
    IKJ1: await db.till.create({ data: { tenantId: T, branchId: branches.IKJ, code: "IKJ1", name: "Front counter" } }),
    IKJ2: await db.till.create({ data: { tenantId: T, branchId: branches.IKJ, code: "IKJ2", name: "Phones desk" } }),
    LKI1: await db.till.create({ data: { tenantId: T, branchId: branches.LKI, code: "LKI1", name: "Front counter" } }),
    ABJ1: await db.till.create({ data: { tenantId: T, branchId: branches.ABJ, code: "ABJ1", name: "Front counter" } }),
  }));
  const tillPlan = [
    { till: tills.IKJ1, branch: "IKJ", cashier: people.cashIKJ, manager: people.mgrIKJ, perDay: [4, 9] },
    { till: tills.IKJ2, branch: "IKJ", cashier: people.cashIKJ2, manager: people.mgrIKJ, perDay: [2, 6] },
    { till: tills.LKI1, branch: "LKI", cashier: people.cashLKI, manager: people.mgrLKI, perDay: [3, 7] },
    { till: tills.ABJ1, branch: "ABJ", cashier: people.cashABJ, manager: people.mgrABJ, perDay: [2, 5] },
  ] as const;

  // ---- three weeks of trading (each till, each day: open, sell, close)
  const settings = { vatRatePct: 7.5, pricesIncludeVat: true };
  const customers: { name: string; phone: string }[] = Array.from({ length: 60 }, () => ({ name: `${pick(FIRST)} ${pick(LAST)}`, phone: `0${pick(["803", "806", "813", "816", "703", "706", "810", "905", "802", "808"])}${between(1000000, 9999999)}` }));
  const seq: Record<string, number> = {};
  let n = 0;
  const lagosDay = (daysAgo: number, hour: number, minute: number) => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - daysAgo);
    d.setUTCHours(hour - 1, minute, between(0, 59), 0); // Lagos is UTC+1
    return d;
  };
  const sold: { saleId: string; lineId?: string; till: string; daysAgo: number }[] = [];

  for (let daysAgo = DAYS; daysAgo >= 1; daysAgo--) {
    if (daysAgo === 14 || daysAgo === 7) await restock();
    const sunday = lagosDay(daysAgo, 12, 0).getUTCDay() === 0;
    for (const plan of tillPlan) {
      if (sunday && plan.till.code !== "IKJ1") continue;
      const u = { tenantId: T, userId: plan.cashier.id, userName: plan.cashier.name };
      const sessionId = `ses-demo-${plan.till.code}-${daysAgo}`;
      const float = naira(pick([20000, 25000, 30000, 50000]));
      await tx((db) => applyEvent(db, u, { type: "open", id: sessionId, tillId: plan.till.id, openedAt: lagosDay(daysAgo, 8, between(30, 59)), openingFloat: float, cashierId: plan.cashier.id }));

      const count = between(plan.perDay[0], plan.perDay[1]) + (sunday ? -2 : 0);
      for (let k = 0; k < count; k++) {
        const stock = await tx((db) => db.stockLevel.findMany({ where: { branchId: branches[plan.branch], qty: { gt: 0 } } }));
        const avail = items.filter((i) => stock.some((s) => s.itemId === i.row.id));
        if (!avail.length) break;
        // A big-ticket item usually, often with an accessory; sometimes accessories only.
        const big = avail.filter((i) => i.row.isSerialised);
        const small = avail.filter((i) => !i.row.isSerialised);
        const chosen = (rand() < 0.75 && big.length ? [pick(big)] : []).concat(rand() < 0.6 && small.length ? [pick(small)] : []).concat(!big.length || rand() < 0.15 ? [pick(small.length ? small : avail)] : []);
        const lines: SaleEvent["lines"] = [];
        for (const i of chosen) {
          if (lines.some((l) => l.itemId === i.row.id)) continue;
          let serial: string | null = null;
          if (i.row.isSerialised) {
            const unit = await tx((db) => db.serialUnit.findFirst({ where: { itemId: i.row.id, branchId: branches[plan.branch], status: "IN_STOCK" }, orderBy: { serial: "asc" } }));
            if (!unit) continue;
            serial = unit.serial;
          }
          const onShelf = stock.find((x) => x.itemId === i.row.id)?.qty ?? 0;
          const qty = i.row.isSerialised ? 1 : Math.min(onShelf, between(1, 3));
          const price = toKobo(i.row.sellPrice);
          // Most sales at list price; some with a small discount; a few bigger ones a manager approved.
          const r = rand();
          const forced = daysAgo === 6 && plan.till.code === "LKI1" && k === 0 && !lines.length;
          const pct = forced ? 10 : r < 0.12 ? pick([2, 3, 5]) : r < 0.16 ? pick([8, 10]) : 0;
          const discount = Math.round((price * qty * pct) / 100 / 100) * 100;
          lines.push({ itemId: i.row.id, qty, unitPrice: price, discount, serial });
        }
        if (!lines.length) continue;
        const priced = priceSale(lines.map((l) => ({ ...l })), settings);
        const total = priced.total;
        const bigDiscount = lines.some((l) => l.discount * 100 > l.unitPrice * l.qty * 5);
        // Payment: card for most big tickets, transfer often, cash for small; sometimes split.
        const p = rand();
        let payments: SaleEvent["payments"];
        let changeGiven = 0;
        if (total > naira(150000) && p < 0.15) {
          const card = Math.round((total * 0.7) / 100000) * 100000;
          payments = [{ method: "CARD", amount: card, reference: `POS ${between(100000, 999999)}` }, { method: "CASH", amount: total - card }];
        } else if (total > naira(150000) ? p < 0.55 : p < 0.25) payments = [{ method: "CARD", amount: total, reference: `POS ${between(100000, 999999)}` }];
        else if (p < 0.8) payments = [{ method: "TRANSFER", amount: total, reference: `TRF${between(1000000, 9999999)}` }];
        else {
          payments = [{ method: "CASH", amount: total }];
          const tendered = Math.ceil(total / naira(1000)) * naira(1000);
          changeGiven = tendered - total;
        }
        const withCustomer = lines.some((l) => l.serial) || rand() < 0.3;
        const id = `sale-demo-${++n}`;
        seq[plan.till.code] = (seq[plan.till.code] ?? 0) + 1;
        const hour = between(9, 18);
        // One cashier forgot to get approval for a 10% discount: shows up under "Needs checking".
        const approvedById = bigDiscount && !(daysAgo === 6 && plan.till.code === "LKI1") ? plan.manager.id : null;
        await tx((db) =>
          applyEvent(db, u, {
            type: "sale",
            id,
            tillId: plan.till.id,
            sessionId,
            cashierId: plan.cashier.id,
            receiptNo: formatReceiptNo(plan.till.code, seq[plan.till.code]),
            soldAt: lagosDay(daysAgo, hour, between(0, 59)),
            customer: withCustomer ? pick(customers) : null,
            lines,
            payments,
            changeGiven,
            total,
            approvedById,
            custom: rand() < 0.5 ? { howDidYouHear: pick(["Walk-in", "Walk-in", "Instagram", "Referral", "Radio"]) } : {},
          }),
        );
        sold.push({ saleId: id, till: plan.till.code, daysAgo });
      }

      // A few returns: a faulty unit brought back a day or two later.
      if (rand() < 0.12) {
        const earlier = sold.filter((s) => s.till === plan.till.code && s.daysAgo > daysAgo && s.daysAgo - daysAgo <= 3);
        const target = earlier.length ? pick(earlier) : null;
        if (target) {
          const line = await tx((db) => db.saleLine.findFirst({ where: { saleId: target.saleId, returnedQty: 0 }, orderBy: { lineTotal: "desc" } }));
          if (line) {
            seq[plan.till.code]++;
            await tx((db) =>
              applyEvent(db, { tenantId: T, userId: plan.manager.id, userName: plan.manager.name }, {
                type: "return",
                id: `ret-demo-${++n}`,
                tillId: plan.till.id,
                sessionId,
                cashierId: plan.manager.id,
                receiptNo: formatReceiptNo(plan.till.code, seq[plan.till.code]),
                soldAt: lagosDay(daysAgo, between(10, 17), between(0, 59)),
                originalSaleId: target.saleId,
                lines: [{ saleLineId: line.id, qty: 1 }],
                payments: [{ method: line.serial ? "TRANSFER" : "CASH", amount: Math.round(toKobo(line.lineTotal) / line.qty) }],
                reason: line.serial ? pick(["Dead on arrival - won't power on", "Screen fault", "Customer changed mind (unopened)"]) : "Wrong item",
              }),
            );
          }
        }
      }

      // Day end: count the drawer (usually right, sometimes a little out).
      const sum = await tx((db) => sessionSummary(db, sessionId));
      const off = rand() < 0.15 ? pick([-naira(500), -naira(1000), naira(200), -naira(2000)]) : 0;
      await tx(async (db) => {
        await closeSession(db, { tenantId: T, userId: plan.manager.id, userName: plan.manager.name }, { sessionId, countedCash: sum.expectedCash + off, notes: off < 0 ? "Short - cashier to explain" : null });
        await db.tillSession.update({ where: { id: sessionId }, data: { closedAt: lagosDay(daysAgo, 19, between(0, 40)) } });
      });
    }
  }
  // Tills issued these numbers; devices that connect start after them.
  await tx(async (db) => {
    for (const [code, last] of Object.entries(seq)) await db.till.updateMany({ where: { code }, data: { lastSeqIssued: last } });
  });
  log(`Demo: ${n} sales and returns over ${DAYS} days`);

  await restock(); // this morning's delivery, so every shop has stock for a live demo

  // ---- this week: a transfer on the road, an order waiting, a count with a missing phone
  await tx(async (db) => {
    const phone = items.find((i) => i.def.sku === "TEC-SP30-128")!;
    const units = await db.serialUnit.findMany({ where: { itemId: phone.row.id, branchId: branches.HQ, status: "IN_STOCK" }, take: 3 });
    const cable = items.find((i) => i.def.sku === "ORA-USBC")!;
    await sendTransfer(db, actor, { fromBranchId: branches.HQ, toBranchId: branches.ABJ, notes: "Waybill via GIG Logistics", lines: [{ itemId: phone.row.id, qty: units.length, serials: units.map((u) => u.serial) }, { itemId: cable.row.id, qty: Math.min(10, (await db.stockLevel.findUniqueOrThrow({ where: { itemId_branchId: { itemId: cable.row.id, branchId: branches.HQ } } })).qty), serials: [] }] });
    const { nextDocNo } = await import("../src/lib/docno");
    const hisense = suppliers[2];
    await db.purchaseOrder.create({
      data: {
        tenantId: T,
        number: await nextDocNo(db, T, "purchaseOrder"),
        supplierId: hisense.id,
        branchId: branches.HQ,
        status: "ORDERED",
        createdBy: people.owner.name,
        expectedOn: lagosDay(-4, 12, 0),
        notes: "Before the Christmas rush",
        lines: { create: items.filter((i) => i.def.supplier === 2).map((i) => ({ tenantId: T, itemId: i.row.id, qtyOrdered: i.row.isSerialised ? 6 : 20, unitCost: (i.def.cost * 1.02).toFixed(2) })) },
      },
    });
  });
  await tx(async (db) => {
    const count = await startCount(db, { tenantId: T, userName: people.mgrIKJ.name }, branches.IKJ, "Weekly phones count");
    let dropped = false;
    for (const sku of ["TEC-SP30-128", "INF-HOT50-128", "SAM-A16-128", "ORA-PB20K"]) {
      const it = items.find((i) => i.def.sku === sku)!;
      if (it.row.isSerialised) {
        const units = await db.serialUnit.findMany({ where: { itemId: it.row.id, branchId: branches.IKJ, status: "IN_STOCK" }, orderBy: { serial: "asc" } });
        // One phone can't be found.
        const drop: boolean = !dropped && units.length >= 2;
        dropped ||= drop;
        await recordCount(db, { tenantId: T, userName: people.mgrIKJ.name }, count.id, it.row.id, { serials: units.slice(drop ? 1 : 0).map((x) => x.serial) });
      } else {
        const lvl = await db.stockLevel.findUniqueOrThrow({ where: { itemId_branchId: { itemId: it.row.id, branchId: branches.IKJ } } });
        await recordCount(db, { tenantId: T, userName: people.mgrIKJ.name }, count.id, it.row.id, { qty: Math.max(0, lvl.qty - 1) });
      }
    }
    await postCount(db, { tenantId: T, userName: people.mgrIKJ.name }, count.id);
  });

  // History dates: documents and stock moves on the days they happened.
  await tx(async (db) => {
    await db.$executeRaw`UPDATE "GoodsReceipt" SET "createdAt" = now() - interval '28 days' + (random() * interval '3 days') WHERE "tenantId" = ${T}`;
    await db.$executeRaw`UPDATE "PurchaseOrder" SET "createdAt" = now() - interval '33 days' WHERE "tenantId" = ${T} AND status = 'RECEIVED'`;
    await db.$executeRaw`UPDATE "Transfer" SET "sentAt" = now() - interval '24 days', "receivedAt" = now() - interval '23 days' WHERE "tenantId" = ${T} AND status = 'RECEIVED'`;
    await db.$executeRaw`UPDATE "Transfer" SET "sentAt" = now() - interval '1 day' WHERE "tenantId" = ${T} AND status = 'IN_TRANSIT'`;
    await db.$executeRaw`UPDATE "StockMove" m SET "createdAt" = g."createdAt" FROM "GoodsReceipt" g WHERE m."refId" = g.id AND m."tenantId" = ${T}`;
    await db.$executeRaw`UPDATE "StockMove" m SET "createdAt" = CASE WHEN m.kind = 'TRANSFER_OUT' THEN t."sentAt" ELSE coalesce(t."receivedAt", t."sentAt") END FROM "Transfer" t WHERE m."refId" = t.id AND m."tenantId" = ${T}`;
    await db.$executeRaw`UPDATE "StockMove" m SET "createdAt" = s."soldAt" FROM "Sale" s WHERE m."refId" = s.id AND m."tenantId" = ${T}`;
    await db.$executeRaw`UPDATE "Sale" SET "syncedAt" = "soldAt" + interval '2 minutes' WHERE "tenantId" = ${T}`;
  });
  log("Demo: ready. Workspace 'demo', owner@demo.test / password123 (see README for the other logins)");
  return tenant;
}
