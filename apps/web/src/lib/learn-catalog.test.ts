import { describe, expect, it } from "vitest";
import { PROBLEMS } from "@eti/knowledge";
import { familyLabel, learnCatalog } from "./learn-catalog";

describe("learnCatalog", () => {
  it("lists every problem in the bank, grouped by family, each family and each problem alphabetised", () => {
    const groups = learnCatalog();
    expect(groups.flatMap((g) => g.problems)).toHaveLength(PROBLEMS.length);
    const labels = groups.map((g) => familyLabel(g.family));
    expect(labels).toEqual([...labels].sort((a, b) => a.localeCompare(b)));
    for (const g of groups) {
      const names = g.problems.map((p) => p.name);
      expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    }
  });

  it("gives every family a plain label", () => {
    for (const g of learnCatalog()) expect(familyLabel(g.family)).not.toMatch(/^[a-z-]+$/);
  });
});
