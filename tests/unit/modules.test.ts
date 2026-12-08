import { describe, expect, it } from "vitest";
import { dependents, withDependencies } from "@/lib/modules";
import { permissionsFor } from "@/lib/permissions";

describe("modules", () => {
  it("adds what a module needs", () => {
    expect([...withDependencies(["analytics"])].sort()).toEqual(["analytics", "core", "inventory", "pos"]);
    expect([...withDependencies([])]).toEqual(["core"]);
    expect([...withDependencies(["nonsense"])]).toEqual(["core"]);
  });
  it("knows what breaks if a module is switched off", () => {
    expect(dependents("inventory", withDependencies(["analytics"])).sort()).toEqual(["pos"]);
  });
  it("offers only the permissions of the client's modules", () => {
    const keys = permissionsFor(withDependencies(["accounting"])).map((p) => p.module);
    expect(new Set(keys)).toEqual(new Set(["core", "accounting"]));
  });
});
