import type { SerialStatus } from "@prisma/client";
import { Badge } from "@/components/ui";

// Display helpers shared by the inventory and POS pages.
export const SERIAL_STATUS: Record<SerialStatus, { label: string; tone: "green" | "indigo" | "slate" | "rose" }> = {
  IN_STOCK: { label: "In stock", tone: "green" },
  IN_TRANSIT: { label: "In transit", tone: "indigo" },
  SOLD: { label: "Sold", tone: "slate" },
  MISSING: { label: "Written off", tone: "rose" },
};

export const dateTime = (d: Date, timeZone: string) => d.toLocaleString("en-GB", { timeZone, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
export const dateOnly = (d: Date, timeZone: string) => d.toLocaleDateString("en-GB", { timeZone, day: "numeric", month: "short", year: "numeric" });

export function warrantyBadge(end: Date | null) {
  if (!end) return null;
  const live = end.getTime() > Date.now();
  return <Badge tone={live ? "green" : "slate"}>{live ? `Warranty to ${end.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : "Warranty ended"}</Badge>;
}

export const PO_STATUS = {
  DRAFT: { label: "Draft", tone: "slate" },
  ORDERED: { label: "Ordered", tone: "indigo" },
  PARTLY_RECEIVED: { label: "Part received", tone: "amber" },
  RECEIVED: { label: "Received", tone: "green" },
  CANCELLED: { label: "Cancelled", tone: "rose" },
} as const;

export const TRANSFER_STATUS = {
  IN_TRANSIT: { label: "In transit", tone: "amber" },
  RECEIVED: { label: "Received", tone: "green" },
  CANCELLED: { label: "Cancelled", tone: "rose" },
} as const;

export const COUNT_STATUS = {
  OPEN: { label: "Counting", tone: "amber" },
  POSTED: { label: "Posted", tone: "green" },
  CANCELLED: { label: "Cancelled", tone: "rose" },
} as const;
