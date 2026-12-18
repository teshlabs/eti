/**
 * Motion shared by the kit. Timings and the easing are the ones in docs/design-v2.md section 7.
 * Only transform and opacity are animated.
 */

import { sampleCurve, SPRING_PUSH, SPRING_SHEET, springCurve } from "./spring";

export const EASE = "cubic-bezier(.2,.8,.2,1)";
export const MS = {
  rise: 400,
  leave: 180,
  wordOut: 120,
  wordIn: 240,
  press: 150,
  chipPop: 200,
  meterDot: 600,
  tabPill: 320,
  push: 320,
  reduced: 150,
} as const;

export function prefersReducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** A CSS cubic-bezier as an easing function, for Svelte transitions that need one. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sampleX = (s: number): number => ((ax * s + bx) * s + cx) * s;
  const sampleY = (s: number): number => ((ay * s + by) * s + cy) * s;
  return (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    // Newton first, then bisection when the slope is flat.
    let s = t;
    for (let i = 0; i < 8; i++) {
      const err = sampleX(s) - t;
      if (Math.abs(err) < 1e-6) return sampleY(s);
      const slope = (3 * ax * s + 2 * bx) * s + cx;
      if (Math.abs(slope) < 1e-6) break;
      s -= err / slope;
    }
    let lo = 0;
    let hi = 1;
    s = t;
    while (lo < hi) {
      const x = sampleX(s);
      if (Math.abs(x - t) < 1e-6) break;
      if (t > x) lo = s;
      else hi = s;
      s = (hi - lo) / 2 + lo;
      if (hi - lo < 1e-7) break;
    }
    return sampleY(s);
  };
}

export const easeOut = cubicBezier(0.2, 0.8, 0.2, 1);

interface TransitionConfig {
  duration: number;
  easing: (t: number) => number;
  css: (t: number, u: number) => string;
}

/** A card appearing: up 10 px and from .98 to full size while it fades in. Reduced motion: a short fade. */
export function rise(_node: Element, opts: { reduced?: boolean } = {}): TransitionConfig {
  const reduced = opts.reduced ?? prefersReducedMotion();
  if (reduced) return { duration: MS.reduced, easing: (t) => t, css: (t) => `opacity: ${t}` };
  return { duration: MS.rise, easing: easeOut, css: (t, u) => `opacity: ${t}; transform: translateY(${10 * u}px) scale(${1 - 0.02 * u})` };
}

/** A card leaving: opacity to 0 and scale .98 over .18 s, before the next one rises. */
export function leave(_node: Element, opts: { reduced?: boolean } = {}): TransitionConfig {
  const reduced = opts.reduced ?? prefersReducedMotion();
  if (reduced) return { duration: MS.reduced, easing: (t) => t, css: (t) => `opacity: ${t}` };
  return { duration: MS.leave, easing: easeOut, css: (t, u) => `opacity: ${t}; transform: scale(${1 - 0.02 * u})` };
}

/** The old word fades out in .12 s. */
export function wordOut(_node: Element, opts: { reduced?: boolean } = {}): TransitionConfig {
  const reduced = opts.reduced ?? prefersReducedMotion();
  return { duration: reduced ? Math.min(MS.wordOut, MS.reduced) : MS.wordOut, easing: (t) => t, css: (t) => `opacity: ${t}` };
}

/** The new word rises in over .24 s, with the same rise as a card. */
export function wordIn(_node: Element, opts: { reduced?: boolean } = {}): TransitionConfig {
  const reduced = opts.reduced ?? prefersReducedMotion();
  if (reduced) return { duration: MS.reduced, easing: (t) => t, css: (t) => `opacity: ${t}` };
  return { duration: MS.wordIn, easing: easeOut, css: (t, u) => `opacity: ${t}; transform: translateY(${10 * u}px) scale(${1 - 0.02 * u})` };
}

/** Value at time `elapsedMs` of a count from `from` to `to` over `durationMs`, eased out. */
export function countAt(from: number, to: number, elapsedMs: number, durationMs: number): number {
  if (durationMs <= 0 || elapsedMs >= durationMs) return to;
  return from + (to - from) * easeOut(Math.max(0, elapsedMs) / durationMs);
}

/** Count a number to a new value; returns a function that stops it. Reduced motion jumps straight there. */
export function countUp(from: number, to: number, onValue: (v: number) => void, durationMs: number = MS.chipPop, reduced: boolean = prefersReducedMotion()): () => void {
  if (reduced || from === to) {
    onValue(to);
    return () => undefined;
  }
  const start = performance.now();
  let frame = 0;
  const tick = (now: number): void => {
    const v = countAt(from, to, now - start, durationMs);
    onValue(Math.round(v));
    if (now - start < durationMs) frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(frame);
}

/** Pause every animation while the app is hidden: sets data-hidden on the document element. */
export function watchVisibility(doc: Document = document): () => void {
  const root = doc.documentElement;
  const sync = (): void => {
    if (doc.hidden) root.dataset["hidden"] = "";
    else delete root.dataset["hidden"];
  };
  sync();
  doc.addEventListener("visibilitychange", sync);
  return () => doc.removeEventListener("visibilitychange", sync);
}

/** A chip's count: each tap adds one, and past 8 it goes back to 0. */
export function nextChipCount(count: number): number {
  return count >= 8 ? 0 : count + 1;
}

const pushCurve = springCurve(SPRING_PUSH);
const sheetCurve = springCurve(SPRING_SHEET);

/** How far the screen underneath moves while a new one covers it, as a share of its width (the parallax). */
export const PARALLAX = 0.28;

/**
 * Tab change: a fade-through, the pattern Material and most large apps use between top-level
 * destinations. The old tab fades out in 90 ms; only then does the new one fade in over 210 ms while
 * it grows from 98.5 percent. The two never show at the same time, which is what made the old
 * cross-fade look like one page smeared over the other. Reduced motion: an instant switch.
 */
export const TAB_OUT_MS = 90;
export const TAB_IN_MS = 210;
export function tabEnter(_node: Element, opts: { reduced?: boolean } = {}): TransitionConfig & { delay: number } {
  const reduced = opts.reduced ?? prefersReducedMotion();
  if (reduced) return { delay: 0, duration: 0, easing: (t) => t, css: () => "" };
  return { delay: TAB_OUT_MS, duration: TAB_IN_MS, easing: easeOut, css: (t, u) => `opacity: ${t}; transform: scale(${(1 - 0.015 * u).toFixed(4)})` };
}
export function tabLeave(_node: Element, opts: { reduced?: boolean } = {}): TransitionConfig & { delay: number } {
  const reduced = opts.reduced ?? prefersReducedMotion();
  if (reduced) return { delay: 0, duration: 0, easing: (t) => t, css: () => "" };
  // Linear on the way out: an eased fade lingers near full strength, which is the overlap this avoids.
  return { delay: 0, duration: TAB_OUT_MS, easing: (t) => t, css: (t) => `opacity: ${t}` };
}

/**
 * Pushing a screen on: the new one slides in from the right edge on a critically damped spring while
 * the one beneath moves only 28 percent of the way left and dims (parallax). Going back reverses it:
 * the top screen slides off to the right and the one beneath comes back from the left. Reduced motion:
 * a plain short fade, no movement.
 */
export function pushEnter(_node: Element, opts: { back?: boolean; reduced?: boolean } = {}): TransitionConfig {
  const reduced = opts.reduced ?? prefersReducedMotion();
  if (reduced) return { duration: MS.reduced, easing: (t) => t, css: (t) => `opacity: ${t}` };
  // Forward, the new screen arrives from the full width; back, the one underneath returns from its parallax offset.
  const from = opts.back ? -Math.round(PARALLAX * 100) : 100;
  const dim = opts.back;
  return {
    duration: pushCurve.durationMs,
    easing: (t) => sampleCurve(pushCurve.samples, t),
    css: (t) => `opacity: ${dim ? 0.55 + 0.45 * t : 1}; transform: translateX(${from * (1 - t)}%)`,
  };
}
export function pushLeave(_node: Element, opts: { back?: boolean; reduced?: boolean } = {}): TransitionConfig {
  const reduced = opts.reduced ?? prefersReducedMotion();
  if (reduced) return { duration: MS.reduced, easing: (t) => t, css: (t) => `opacity: ${t}` };
  // Forward, the old screen goes only a parallax distance left and dims; back, the top one leaves to the right.
  const to = opts.back ? 100 : -Math.round(PARALLAX * 100);
  const dim = !opts.back;
  return {
    duration: pushCurve.durationMs,
    easing: (t) => sampleCurve(pushCurve.samples, t),
    // Going back, the top screen is the one leaving, so it must stay above the one returning beneath it.
    css: (t) => `opacity: ${dim ? 0.55 + 0.45 * t : 1}; transform: translateX(${to * (1 - t)}%)${opts.back ? "; z-index: 2" : ""}`,
  };
}

/** A sheet rising from the bottom edge on a spring with a small overshoot; the exit is the same spring running back. */
export function sheetRise(_node: Element, opts: { reduced?: boolean } = {}): TransitionConfig {
  const reduced = opts.reduced ?? prefersReducedMotion();
  if (reduced) return { duration: MS.reduced, easing: (t) => t, css: (t) => `opacity: ${t}` };
  return { duration: sheetCurve.durationMs, easing: (t) => sampleCurve(sheetCurve.samples, t), css: (t) => `opacity: ${Math.min(1, t * 2)}; transform: translateY(${(1 - t) * 100}%)` };
}
export function sheetDrop(_node: Element, opts: { reduced?: boolean } = {}): TransitionConfig {
  const reduced = opts.reduced ?? prefersReducedMotion();
  if (reduced) return { duration: MS.reduced, easing: (t) => t, css: (t) => `opacity: ${t}` };
  return { duration: 220, easing: easeOut, css: (t) => `opacity: ${Math.min(1, t * 2)}; transform: translateY(${(1 - t) * 100}%)` };
}

/** The first-load stagger of a list: each row waits a little longer, up to a cap so a long list is not slow. */
export function staggerDelay(index: number, stepMs = 40, capMs = 320): number {
  return Math.min(capMs, Math.max(0, index) * stepMs);
}

const staggered = new Set<string>();

/**
 * Lists stagger in once, the first time they appear in a session, not on every return to the screen.
 * Returns the delay for a row, or 0 once `listKey` has already played.
 */
export function firstLoadDelay(listKey: string, index: number, reduced: boolean = prefersReducedMotion()): number {
  if (reduced || staggered.has(listKey)) return 0;
  return staggerDelay(index);
}
export function markListShown(listKey: string): void {
  staggered.add(listKey);
}
export function resetStagger(): void {
  staggered.clear();
}

/** Svelte transition for a list row: a rise with the stagger delay. Plays only on a list's first load. */
export function listRow(node: Element, opts: { key: string; index: number; reduced?: boolean }): TransitionConfig & { delay: number } {
  const reduced = opts.reduced ?? prefersReducedMotion();
  const delay = firstLoadDelay(opts.key, opts.index, reduced);
  if (delay === 0 && staggered.has(opts.key)) return { delay: 0, duration: 0, easing: (t) => t, css: () => "" };
  const base = rise(node, { reduced });
  return { ...base, delay };
}
