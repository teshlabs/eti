/** Level as shown to the volunteer, for example "-18 dBFS". Null when there is no sound. */
export function formatLevel(db: number | null): string | null {
  if (db === null || !Number.isFinite(db)) return null;
  return `${Math.round(db)} dBFS`;
}

export interface NumberRow {
  label: string;
  value: string;
}

/**
 * Rows for the Numbers card. A value the browser did not give is left out rather than
 * shown as a blank, and the card is hidden when no rows remain.
 */
export function numberRows(report: {
  contextSampleRate: number;
  trackSampleRate: number | null;
  channelCount: number | null;
}): NumberRow[] {
  const rows: NumberRow[] = [];
  if (report.contextSampleRate > 0) {
    rows.push({ label: "Sample rate (audio)", value: `${report.contextSampleRate} Hz` });
  }
  if (report.trackSampleRate !== null) {
    rows.push({ label: "Sample rate (microphone)", value: `${report.trackSampleRate} Hz` });
  }
  if (report.channelCount !== null) {
    rows.push({ label: "Channels", value: String(report.channelCount) });
  }
  return rows;
}
