import { pbkdf2Sync, randomBytes } from "node:crypto";

// A manager's approval PIN. Stored as PBKDF2-SHA256 so the till can check
// it in the browser (Web Crypto) without a connection. Same parameters in
// src/app/till/[tillId]/till-store.ts.
export const PIN_ITERATIONS = 100_000;

export function hashPin(pin: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = pbkdf2Sync(pin, Buffer.from(salt, "hex"), PIN_ITERATIONS, 32, "sha256").toString("hex");
  return { salt, hash };
}

export const pinOk = (pin: string) => /^\d{6}$/.test(pin) && !/^(\d)\1{5}$/.test(pin) && !["123456", "654321", "012345"].includes(pin);
