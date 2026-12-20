import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { EvalSituation } from "./eval";
import { reviewData } from "./review-data";
import { applyVerdicts } from "./review-apply";

const repo = resolve(__dirname, "../../..");
const situations = JSON.parse(readFileSync(resolve(repo, "docs/eval/situations.json"), "utf8")) as EvalSituation[];

describe("the review page's data", () => {
  it("matches what the engine says today (run npm -w @eti/replay run review-data after changing advice)", () => {
    const saved = JSON.parse(readFileSync(resolve(repo, "apps/web/src/review/review-data.json"), "utf8")) as unknown;
    expect(saved).toEqual(reviewData(situations));
  });

  it("covers the 57 situations and the 52 problems", () => {
    const data = reviewData(situations);
    expect(data.situations).toHaveLength(57);
    expect(data.problems).toHaveLength(52);
  });
});

describe("applying Daniel's verdicts", () => {
  it("writes a Right as the draft, a Wrong with an answer as that answer, and leaves Not sure alone", () => {
    const [a, b, c] = situations;
    const out = applyVerdicts(situations, {
      kind: "eti-review-verdicts",
      situations: {
        [a!.id]: { verdict: "right" },
        [b!.id]: { verdict: "wrong", answer: null },
        [c!.id]: { verdict: "unsure", note: "Ask on Sunday" },
      },
      problems: {},
    });
    expect(out.situations[0]!.daniel).toEqual(a!.expected);
    expect(out.situations[0]!.status).toBe("answered");
    expect(out.situations[1]!.daniel).toEqual({ problem: null });
    expect(out.situations[2]!.daniel).toBe(c!.daniel);
    expect(out.situations[2]!.status).toBe(c!.status);
    expect(out.changed).toBe(2);
  });

  it("rejects a file that is not a verdicts export", () => {
    expect(() => applyVerdicts(situations, { kind: "something else" } as never)).toThrow();
  });
});
