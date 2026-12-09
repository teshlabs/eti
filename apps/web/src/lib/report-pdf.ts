import { formatClock, formatDuration, type ServiceReport } from "@eti/engine";

/**
 * Writes the report as a PDF without a library, so "Save as PDF" works the same in a browser and in
 * the Android app, offline. Only the standard Helvetica fonts are used, so nothing is embedded and
 * the file stays a few kilobytes. Text is limited to Latin-1; anything else becomes a plain stand-in.
 */

const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN = 48;
const BODY_W = PAGE_W - MARGIN * 2;

/** Helvetica width in 1/1000 em for the characters a report uses; unknown ones count as an average letter. */
const AVG = 520;
const WIDTHS: Record<string, number> = { " ": 278, i: 222, l: 222, j: 222, t: 278, f: 278, r: 333, I: 278, ".": 278, ",": 278, ":": 278, "'": 191, "-": 333, "(": 333, ")": 333, m: 833, w: 722, M: 833, W: 944 };
function widthOf(text: string, size: number, bold: boolean): number {
  let w = 0;
  for (const ch of text) w += (WIDTHS[ch] ?? AVG) * (bold ? 1.06 : 1);
  return (w * size) / 1000;
}

function latin1(text: string): string {
  return Array.from(text, (ch) => {
    const code = ch.codePointAt(0) ?? 63;
    if (ch === "…") return "...";
    if (ch === "’" || ch === "‘") return "'";
    if (ch === "“" || ch === "”") return '"';
    if (ch === "–" || ch === "—") return "-";
    return code < 256 ? ch : "?";
  }).join("");
}

function escapeText(text: string): string {
  return latin1(text).replace(/[\\()]/g, (c) => `\\${c}`);
}

function wrap(text: string, size: number, bold: boolean, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line === "" ? word : `${line} ${word}`;
    if (widthOf(next, size, bold) <= maxWidth || line === "") line = next;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line !== "") lines.push(line);
  return lines;
}

class Page {
  ops: string[] = [];
}

class Writer {
  pages: Page[] = [new Page()];
  /** Distance from the top of the page, in points. */
  y = MARGIN;

  private get page(): Page {
    return this.pages[this.pages.length - 1] as Page;
  }
  ensure(height: number): void {
    if (this.y + height > PAGE_H - MARGIN) {
      this.pages.push(new Page());
      this.y = MARGIN;
    }
  }
  text(x: number, size: number, str: string, bold = false, gray = 0): void {
    this.page.ops.push(`BT /${bold ? "F2" : "F1"} ${size} Tf ${gray} g ${x.toFixed(1)} ${(PAGE_H - this.y - size).toFixed(1)} Td (${escapeText(str)}) Tj ET`);
  }
  paragraph(str: string, size: number, options: { bold?: boolean; gray?: number; indent?: number; after?: number } = {}): void {
    const indent = options.indent ?? 0;
    const lead = size * 1.3;
    for (const line of wrap(str, size, options.bold ?? false, BODY_W - indent)) {
      this.ensure(lead);
      this.text(MARGIN + indent, size, line, options.bold ?? false, options.gray ?? 0);
      this.y += lead;
    }
    this.y += options.after ?? 0;
  }
  rect(x: number, yTop: number, w: number, h: number, gray: number): void {
    this.page.ops.push(`${gray} g ${x.toFixed(1)} ${(PAGE_H - yTop - h).toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f`);
  }
  polyline(points: Array<[number, number]>, width: number): void {
    if (points.length < 2) return;
    const [first, ...rest] = points as [[number, number], ...Array<[number, number]>];
    this.page.ops.push(`0 G ${width} w ${first[0].toFixed(1)} ${(PAGE_H - first[1]).toFixed(1)} m ${rest.map(([x, y]) => `${x.toFixed(1)} ${(PAGE_H - y).toFixed(1)} l`).join(" ")} S`);
  }
  hline(yTop: number): void {
    this.page.ops.push(`0.75 G 0.5 w ${MARGIN} ${(PAGE_H - yTop).toFixed(1)} m ${PAGE_W - MARGIN} ${(PAGE_H - yTop).toFixed(1)} l S`);
  }
}

export function reportToPdf(report: ServiceReport, churchName: string): Uint8Array {
  const w = new Writer();
  const date = new Date(report.startedAt).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  w.paragraph(`${churchName} - service report`, 10, { gray: 0.4 });
  w.paragraph(report.headline, 26, { bold: true, after: 2 });
  w.paragraph(`${date} · ${formatDuration(report.durationSeconds)}`, 11, { gray: 0.4, after: 6 });
  w.paragraph(report.summary, 12, { after: 10 });

  // Four numbers in a row.
  w.ensure(54);
  const colW = BODY_W / report.stats.length;
  report.stats.forEach((s, i) => {
    w.text(MARGIN + i * colW, 20, s.value, true);
  });
  w.y += 26;
  report.stats.forEach((s, i) => {
    w.text(MARGIN + i * colW, 9, s.label, false, 0.4);
  });
  w.y += 22;

  // Loudness line with the good range as a pale band.
  w.paragraph("How loud, all service", 14, { bold: true, after: 4 });
  if (report.series.length > 1) {
    const chartH = 110;
    w.ensure(chartH + 40);
    const top = w.y;
    const dbs = report.series.map((p) => p[1]);
    const lows = report.segments.flatMap((s) => (s.range ? [s.range.low] : []));
    const highs = report.segments.flatMap((s) => (s.range ? [s.range.high] : []));
    const lo = Math.floor(Math.min(...dbs, ...lows, 60) / 5) * 5;
    const hi = Math.ceil(Math.max(...dbs, ...highs, 90) / 5) * 5;
    const total = Math.max(1, report.durationSeconds);
    const xOf = (t: number): number => MARGIN + (Math.min(t, total) / total) * BODY_W;
    const yOf = (db: number): number => top + chartH - ((db - lo) / (hi - lo)) * chartH;
    for (const seg of report.segments) {
      if (!seg.range) continue;
      w.rect(xOf(seg.from), yOf(seg.range.high), Math.max(0.5, xOf(seg.to) - xOf(seg.from)), yOf(seg.range.low) - yOf(seg.range.high), 0.9);
    }
    w.polyline(report.series.map(([t, db]): [number, number] => [xOf(t), yOf(db)]), 1.2);
    w.text(MARGIN - 2, 8, `${hi}`, false, 0.4);
    w.y = top + chartH + 4;
    // Moment names under their stretch of the line.
    for (const seg of report.segments) {
      const x = xOf(seg.from);
      if (xOf(seg.to) - x > 34) w.text(x, 8, seg.label, false, 0.4);
    }
    w.y += 14;
  }
  w.paragraph(report.loudestSentence, 11, { after: 10 });

  w.paragraph("What was fixed", 14, { bold: true, after: 4 });
  if (report.fixes.length === 0) w.paragraph("Nothing needed fixing.", 11, { after: 10 });
  else {
    for (const f of report.fixes) {
      w.ensure(16);
      w.text(MARGIN, 10, formatClock(f.t), false, 0.4);
      w.text(MARGIN + 52, 10, f.result, true);
      w.y += 14;
      w.paragraph(f.what, 11, { indent: 52, after: 4 });
    }
    w.y += 6;
  }

  w.hline(w.y);
  w.y += 10;
  w.paragraph("For next Sunday", 14, { bold: true, after: 4 });
  if (report.nextSunday.length === 0) w.paragraph("Nothing to plan for.", 11, { after: 8 });
  report.nextSunday.forEach((note, i) => w.paragraph(`${i + 1}. ${note}`, 11, { indent: 12, after: 4 }));
  w.y += 6;
  w.paragraph(report.ears.sentence, 11, { after: 14 });
  w.paragraph("Made on the phone by Etí. The sound never left it.", 9, { gray: 0.5 });

  return assemble(w.pages);
}

/** Lays out the objects with a correct cross-reference table. */
function assemble(pages: Page[]): Uint8Array {
  const objects: string[] = [];
  const add = (body: string): number => objects.push(body);
  add("<< /Type /Catalog /Pages 2 0 R >>");
  const kids = pages.map((_, i) => `${5 + i * 2} 0 R`).join(" ");
  add(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  pages.forEach((page, i) => {
    const content = `${page.ops.join("\n")}\n`;
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`);
    add(`<< /Length ${content.length} >>\nstream\n${content}endstream`);
  });

  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

  // Every character is Latin-1 by construction, so one byte each.
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
}
