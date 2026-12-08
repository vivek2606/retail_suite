import { z } from "zod";

// What a till sends up (POST /api/pos/sync). Made in the browser, often
// offline, so every event has its own id: sending it twice is harmless.
// Money in kobo.

const id = z.string().min(8).max(64);
const kobo = z.number().int().min(0).max(1e13);
const when = z.coerce.date();
const payment = z.object({ method: z.enum(["CASH", "CARD", "TRANSFER", "OTHER"]), amount: kobo, reference: z.string().max(80).optional().nullable() });

export const openEvent = z.object({ type: z.literal("open"), id, tillId: id, openedAt: when, openingFloat: kobo, cashierId: id });

export const saleEvent = z.object({
  type: z.literal("sale"),
  id,
  tillId: id,
  sessionId: id,
  cashierId: id,
  receiptNo: z.string().min(3).max(40),
  soldAt: when,
  customer: z.object({ name: z.string().trim().max(120), phone: z.string().trim().max(30) }).optional().nullable(),
  lines: z
    .array(z.object({ itemId: id, qty: z.number().int().min(1).max(10000), unitPrice: kobo, discount: kobo, serial: z.string().trim().max(80).optional().nullable() }))
    .min(1)
    .max(200),
  payments: z.array(payment).min(1).max(10),
  changeGiven: kobo,
  total: kobo, // what the till showed; the server works it out again
  approvedById: id.optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
  custom: z.record(z.string(), z.unknown()).optional(),
});

export const returnEvent = z.object({
  type: z.literal("return"),
  id,
  tillId: id,
  sessionId: id,
  cashierId: id,
  receiptNo: z.string().min(3).max(40),
  soldAt: when,
  originalSaleId: id,
  lines: z.array(z.object({ saleLineId: id, qty: z.number().int().min(1) })).min(1),
  payments: z.array(payment).min(1).max(5),
  reason: z.string().trim().min(2).max(300),
});

export const tillEvent = z.discriminatedUnion("type", [openEvent, saleEvent, returnEvent]);
export type TillEvent = z.infer<typeof tillEvent>;
export type SaleEvent = z.infer<typeof saleEvent>;
export type ReturnEvent = z.infer<typeof returnEvent>;
export type OpenEvent = z.infer<typeof openEvent>;

export const RECEIPT_BLOCK = 200; // receipt numbers a till takes at a time
