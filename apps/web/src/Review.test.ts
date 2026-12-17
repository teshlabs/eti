// @vitest-environment happy-dom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import Review from "./Review.svelte";
import data from "./review/review-data.json";

let app: ReturnType<typeof mount> | null = null;
afterEach(() => {
  if (app) void unmount(app);
  app = null;
  document.body.innerHTML = "";
  localStorage.clear();
});

const press = (label: string): void => {
  const b = [...document.querySelectorAll("button")].find((x) => x.textContent?.trim() === label);
  if (!b) throw new Error(`No button ${label}`);
  b.click();
  flushSync();
};

describe("the review page", () => {
  it("shows the first situation with what Etí says, and a Right moves on and is kept", () => {
    app = mount(Review, { target: document.body, props: { onBack: () => {}, data } });
    flushSync();
    expect(document.body.textContent).toContain(data.situations[0]!.title);
    expect(document.body.textContent).toContain("Etí says now");
    press("Right");
    expect(document.body.textContent).toContain(data.situations[1]!.title);
    expect(JSON.parse(localStorage.getItem("eti.reviewVerdicts") ?? "{}").situations[data.situations[0]!.id]).toEqual({ verdict: "right" });
  });

  it("Wrong asks what it should say, and keeps that answer", () => {
    app = mount(Review, { target: document.body, props: { onBack: () => {}, data } });
    flushSync();
    press("Wrong");
    press("Say nothing");
    expect(JSON.parse(localStorage.getItem("eti.reviewVerdicts") ?? "{}").situations[data.situations[0]!.id]).toEqual({ verdict: "wrong", answer: null });
  });

  it("reviews the problems too", () => {
    app = mount(Review, { target: document.body, props: { onBack: () => {}, data } });
    flushSync();
    const problems = [...document.querySelectorAll("button")].find((x) => x.textContent?.startsWith("Problems"));
    problems!.click();
    flushSync();
    expect(document.body.textContent).toContain(data.problems[0]!.name);
    press("Needs a change");
    expect(JSON.parse(localStorage.getItem("eti.reviewVerdicts") ?? "{}").problems[data.problems[0]!.id]).toEqual({ verdict: "change" });
  });
});
