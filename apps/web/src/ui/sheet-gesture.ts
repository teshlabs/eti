/**
 * Drag-to-dismiss for a bottom sheet, as pure decisions so they can be tested without a finger.
 * Pulling down follows the finger; pulling up past rest resists like a rubber band, so the sheet
 * never leaves its edge.
 */

/** Where the panel sits for a drag of `dy` pixels (positive is down). */
export function dragOffset(dy: number): number {
  if (dy >= 0) return dy;
  // Resistance upward: a long pull moves it only a few pixels.
  return -Math.min(24, Math.sqrt(-dy) * 2);
}

export interface Release {
  /** Distance the panel was pulled down, px. */
  offset: number;
  /** Speed at release, px per second, positive is down. */
  velocity: number;
  /** Panel height, px. */
  height: number;
}

/** A fling down, or a drag past a third of the panel, closes it. Otherwise it springs back. */
export function shouldDismiss({ offset, velocity, height }: Release): boolean {
  if (velocity > 700) return true;
  if (velocity < -300) return false;
  return offset > height / 3;
}

/** Tracks recent pointer positions to give the release velocity in px per second. */
export function createVelocityTracker(): { add(y: number, time: number): void; velocity(): number; reset(): void } {
  let samples: Array<{ y: number; t: number }> = [];
  return {
    add(y, t) {
      samples.push({ y, t });
      // Only the last 100 ms say how fast the finger was moving when it let go.
      samples = samples.filter((s) => t - s.t <= 100);
    },
    velocity() {
      const first = samples[0];
      const last = samples[samples.length - 1];
      if (!first || !last || last.t === first.t) return 0;
      return ((last.y - first.y) / (last.t - first.t)) * 1000;
    },
    reset() {
      samples = [];
    },
  };
}
