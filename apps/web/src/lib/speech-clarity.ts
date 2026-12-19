/**
 * Plain words for a measured speech transmission index. The bands follow the qualification scale
 * used with IEC 60268-16 (0.75, 0.60, 0.45, 0.30); 0.50 is the figure commonly asked of a system
 * that carries speech, so anything under the Fair band is marked for a look.
 */
export function clarityWords(sti: number): { word: string; flag: boolean } {
  if (sti >= 0.75) return { word: "Excellent", flag: false };
  if (sti >= 0.6) return { word: "Good", flag: false };
  if (sti >= 0.45) return { word: "Fair", flag: false };
  if (sti >= 0.3) return { word: "Poor", flag: true };
  return { word: "Bad", flag: true };
}

/** The result line on the room check: the word, then the index to two places. */
export function clarityResult(sti: number): string {
  return `${clarityWords(sti).word}, ${sti.toFixed(2)}`;
}

/** The measured index kept with a room, or null for rooms saved before the speech test or where it was not heard. */
export function savedClarity(record: { speechClarity?: number | null } | null): number | null {
  const value = record?.speechClarity;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
