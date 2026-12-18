/** Level as shown to the volunteer, for example "-18 dBFS". Null when there is no sound. */
export function formatLevel(db: number | null): string | null {
  if (db === null || !Number.isFinite(db)) return null;
  return `${Math.round(db)} dBFS`;
}
