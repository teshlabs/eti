import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { instrumentNode } from "@eti/ml";
import { claimRate, hear, loadHearing, type Ear, type HeardFrame } from "./hears";
import { quietRooms } from "./room-noise";
import { parseWav, toMono } from "./wav";

/**
 * Measures how often Etí claims an instrument where none plays, and how often it still hears the
 * instruments where they do. Usage:
 *
 *   tsx src/hears-cli.ts <ear: mn10|yamnet> <out.json> [noise-dir] [music-dir] [speech-dir]
 *
 * The folders hold 48 kHz mono WAVs. The quiet rooms are synthetic and always run. Recordings are
 * evaluation-only and are not part of the repo; their licences are recorded where they are kept.
 */

const RATE = 48000;

interface Row {
  group: "quiet room" | "noise" | "music" | "soft music" | "speech";
  name: string;
  claimRate: number;
  /** Share of judged frames claiming anything other than voices. */
  instrumentRate: number;
  top: string;
  /** Share of judged frames claiming something outside the keys family (keys was claimed everywhere before the fix). */
  nonKeysRate: number;
  /** Share of judged frames the room gate called music. */
  musicRate: number;
}

function summarise(group: Row["group"], name: string, frames: HeardFrame[]): Row {
  const judged = frames.filter((f) => f.timeSeconds >= 2);
  const counts = new Map<string, number>();
  for (const f of judged) for (const d of f.frame.playing) counts.set(d.id, (counts.get(d.id) ?? 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, n]) => `${id} ${Math.round((100 * n) / Math.max(1, judged.length))}%`);
  const nonVoice = judged.filter((f) => f.frame.playing.some((d) => instrumentNode(d.id)?.family !== "voices")).length;
  const nonKeys = judged.filter((f) => f.frame.playing.some((d) => instrumentNode(d.id)?.family !== "keys")).length;
  const music = judged.filter((f) => f.frame.heard === "music").length;
  const share = (n: number): number => (judged.length ? n / judged.length : 0);
  return { group, name, claimRate: claimRate(frames), instrumentRate: share(nonVoice), top: top.join(", ") || "-", nonKeysRate: share(nonKeys), musicRate: share(music) };
}

function wavs(dir: string | undefined): Array<{ name: string; samples: Float32Array }> {
  if (!dir) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".wav"))
    .sort()
    .map((f) => {
      const wav = parseWav(new Uint8Array(readFileSync(join(dir, f))));
      if (wav.sampleRate !== RATE) throw new Error(`${f}: ${wav.sampleRate} Hz, expected ${RATE}`);
      return { name: basename(f, ".wav"), samples: toMono(wav) };
    });
}

async function main(): Promise<void> {
  const args = process.argv.slice(2).filter((a) => a !== "--no-gate");
  const roomGate = !process.argv.includes("--no-gate");
  const [ear = "mn10", out = "hears.json", noiseDir, musicDir, speechDir] = args;
  const models = await loadHearing(ear as Ear);
  const rows: Row[] = [];
  for (const room of quietRooms(RATE)) rows.push(summarise("quiet room", room.name, await hear(models, room.samples, RATE, { roomGate })));
  for (const c of wavs(noiseDir)) rows.push(summarise("noise", c.name, await hear(models, c.samples, RATE, { roomGate })));
  for (const c of wavs(musicDir)) rows.push(summarise("music", c.name, await hear(models, c.samples, RATE, { roomGate })));
  // The same music 20 dB down, as from the back of a hall with a soft band.
  for (const c of wavs(musicDir)) rows.push(summarise("soft music", c.name, await hear(models, c.samples.map((v) => v * 0.1), RATE, { roomGate })));
  for (const c of wavs(speechDir)) rows.push(summarise("speech", c.name, await hear(models, c.samples, RATE, { roomGate })));
  const pc = (v: number): string => `${(100 * v).toFixed(0).padStart(3)}%`;
  for (const r of rows) console.log(`${r.group.padEnd(10)} ${r.name.slice(0, 40).padEnd(40)} any ${pc(r.claimRate)} instr ${pc(r.instrumentRate)} non-keys ${pc(r.nonKeysRate)} gate-music ${pc(r.musicRate)}  ${r.top}`);
  const mean = (g: Row["group"], k: "claimRate" | "instrumentRate" | "nonKeysRate" | "musicRate"): number => {
    const sel = rows.filter((r) => r.group === g);
    return sel.length ? sel.reduce((s, r) => s + r[k], 0) / sel.length : NaN;
  };
  const summary = {
    ear,
    roomGate,
    quietRoomAnyClaim: mean("quiet room", "claimRate"),
    noiseAnyClaim: mean("noise", "claimRate"),
    speechInstrumentClaim: mean("speech", "instrumentRate"),
    musicAnyClaim: mean("music", "claimRate"),
    musicNonKeysClaim: mean("music", "nonKeysRate"),
    musicHeardAsMusic: mean("music", "musicRate"),
    softMusicAnyClaim: mean("soft music", "claimRate"),
    softMusicNonKeysClaim: mean("soft music", "nonKeysRate"),
    softMusicHeardAsMusic: mean("soft music", "musicRate"),
  };
  console.log(JSON.stringify(summary, null, 2));
  writeFileSync(out, JSON.stringify({ summary, rows }, null, 2));
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
