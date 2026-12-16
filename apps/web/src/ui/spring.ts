/**
 * Spring physics for the app's motion. A spring keeps its velocity when its target changes, so a
 * gesture that reverses (a sheet dragged down then let go upward, a push cancelled half way)
 * carries on smoothly instead of restarting from a fixed duration. Only the value it produces is
 * used for transform and opacity, so it runs on the compositor.
 */
export interface SpringConfig {
  /** Pull towards the target. Higher is quicker. */
  stiffness: number;
  /** Friction. Critical damping is 2 * sqrt(stiffness * mass); above it never overshoots. */
  damping: number;
  mass: number;
}

/** Screens sliding: critically damped, so a pushed screen never bounces past its place. */
export const SPRING_PUSH: SpringConfig = { stiffness: 420, damping: 41, mass: 1 };
/** Tabs cross-fading: quick and flat. */
export const SPRING_FADE: SpringConfig = { stiffness: 520, damping: 46, mass: 1 };
/** Sheets rising: a small, deliberate overshoot (under 2 percent). */
export const SPRING_SHEET: SpringConfig = { stiffness: 380, damping: 30, mass: 1 };

export interface SpringState {
  value: number;
  velocity: number;
}

const STEP = 1 / 240;

/** Advances the spring by `dt` seconds towards `target`, in fixed sub-steps so it stays stable at any frame rate. */
export function stepSpring(state: SpringState, target: number, config: SpringConfig, dt: number): SpringState {
  let { value, velocity } = state;
  let left = Math.min(dt, 0.1);
  while (left > 1e-9) {
    const h = Math.min(STEP, left);
    // Fourth-order Runge-Kutta: plain Euler drifts from the true curve by about a percent here.
    const accel = (x: number, v: number): number => (-config.stiffness * (x - target) - config.damping * v) / config.mass;
    const k1v = accel(value, velocity);
    const k1x = velocity;
    const k2v = accel(value + (k1x * h) / 2, velocity + (k1v * h) / 2);
    const k2x = velocity + (k1v * h) / 2;
    const k3v = accel(value + (k2x * h) / 2, velocity + (k2v * h) / 2);
    const k3x = velocity + (k2v * h) / 2;
    const k4v = accel(value + k3x * h, velocity + k3v * h);
    const k4x = velocity + k3v * h;
    value += ((k1x + 2 * k2x + 2 * k3x + k4x) * h) / 6;
    velocity += ((k1v + 2 * k2v + 2 * k3v + k4v) * h) / 6;
    left -= h;
  }
  return { value, velocity };
}

export function isSettled(state: SpringState, target: number, restDistance = 0.002, restVelocity = 0.02): boolean {
  return Math.abs(state.value - target) < restDistance && Math.abs(state.velocity) < restVelocity;
}

/** The curve of a spring going from 0 to 1 from rest, one sample per frame, and how long it takes to settle. */
export function springCurve(config: SpringConfig, frameMs = 16): { samples: number[]; durationMs: number } {
  let state: SpringState = { value: 0, velocity: 0 };
  const samples = [0];
  for (let i = 0; i < 400; i++) {
    state = stepSpring(state, 1, config, frameMs / 1000);
    samples.push(state.value);
    if (isSettled(state, 1)) break;
  }
  samples[samples.length - 1] = 1;
  return { samples, durationMs: (samples.length - 1) * frameMs };
}

/** Reads a curve at progress t in 0..1, interpolating between samples. */
export function sampleCurve(samples: readonly number[], t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const at = t * (samples.length - 1);
  const i = Math.floor(at);
  const a = samples[i] as number;
  const b = samples[i + 1] as number;
  return a + (b - a) * (at - i);
}

/**
 * Drives a spring with requestAnimationFrame. `set` retargets it at any moment and the velocity
 * carries over, which is what makes an interrupted motion reverse cleanly.
 */
export interface SpringDriver {
  readonly value: number;
  readonly velocity: number;
  set(target: number, velocity?: number): void;
  /** Jumps with no motion (used while a finger holds it). */
  jump(value: number): void;
  stop(): void;
}

export function createSpringDriver(
  initial: number,
  config: SpringConfig,
  onValue: (value: number) => void,
  options: { reduced?: boolean; raf?: (cb: (now: number) => void) => number; caf?: (id: number) => void; onSettled?: () => void } = {},
): SpringDriver {
  const raf = options.raf ?? ((cb) => requestAnimationFrame(cb));
  const caf = options.caf ?? ((id) => cancelAnimationFrame(id));
  let state: SpringState = { value: initial, velocity: 0 };
  let target = initial;
  let frame = 0;
  let last = 0;

  const tick = (now: number): void => {
    const dt = last === 0 ? 1 / 60 : (now - last) / 1000;
    last = now;
    state = stepSpring(state, target, config, dt);
    if (isSettled(state, target)) {
      state = { value: target, velocity: 0 };
      frame = 0;
      onValue(state.value);
      options.onSettled?.();
      return;
    }
    onValue(state.value);
    frame = raf(tick);
  };

  return {
    get value() {
      return state.value;
    },
    get velocity() {
      return state.velocity;
    },
    set(next, velocity) {
      target = next;
      if (velocity !== undefined) state = { ...state, velocity };
      if (options.reduced) {
        // Reduced motion: no travel, the value simply arrives.
        state = { value: target, velocity: 0 };
        onValue(target);
        options.onSettled?.();
        return;
      }
      if (frame === 0) {
        last = 0;
        frame = raf(tick);
      }
    },
    jump(value) {
      if (frame !== 0) caf(frame);
      frame = 0;
      state = { value, velocity: 0 };
      target = value;
      onValue(value);
    },
    stop() {
      if (frame !== 0) caf(frame);
      frame = 0;
    },
  };
}
