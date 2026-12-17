import { describe, expect, it } from "vitest";
import { emptyVerdicts, progress, readVerdicts, setProblem, setSituation, writeVerdicts } from "./review-verdicts";

const memory = (): Storage => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } as unknown as Storage;
};

describe("review verdicts", () => {
  it("keeps verdicts on the phone and counts the decided ones", () => {
    const s = memory();
    let v = readVerdicts(s);
    expect(v).toEqual(emptyVerdicts());
    v = setSituation(v, "e01", { verdict: "right" });
    v = setSituation(v, "e02", { verdict: "unsure", note: "Sunday" });
    v = setProblem(v, "feedback-active", { verdict: "approve" });
    writeVerdicts(s, v);
    const back = readVerdicts(s);
    expect(back.situations["e01"]).toEqual({ verdict: "right" });
    expect(progress(back)).toEqual({ situations: 1, problems: 1 });
  });

  it("ignores anything stored that is not a verdicts file", () => {
    const s = memory();
    s.setItem("eti.reviewVerdicts", "{\"kind\":\"other\"}");
    expect(readVerdicts(s)).toEqual(emptyVerdicts());
    s.setItem("eti.reviewVerdicts", "not json");
    expect(readVerdicts(s)).toEqual(emptyVerdicts());
  });
});
