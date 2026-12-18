#!/usr/bin/env -S npx tsx
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { INSTRUMENTS } from "@eti/ml";
import { HOP_SECONDS, align, deskActivity, onsetsFromEnergy, sumEnergies, type DeskChannel } from "./align";
import { fileEnergies } from "./wav-stream";

/**
 * Lines up a phone recording with the XR18's multitrack of the same service and writes, for each
 * 30-second stretch of the phone recording, which instruments the desk says were playing.
 *
 *   npm -w @eti/replay run align -- --phone <part1.wav> [part2.wav ...] --desk <desk.wav> [more.wav ...]
 *                                    --channels <channels.json> [--out <bench.json>]
 *
 * Phone parts are taken in the order given, as one recording. Desk files are taken in order too, and
 * their channels are numbered from 1 across them, so 18 mono files or one 18-channel file both work.
 * channels.json maps desk channel numbers to the bench's instrument names, for example
 * {"1": "singing", "2": "singing", "7": "kit", "9": "bass"}. Channels not listed are left out of the
 * labels but still help the line-up.
 */

function option(args: string[], name: string): string[] {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return [];
  const out: string[] = [];
  for (let j = i + 1; j < args.length && !args[j]!.startsWith("--"); j++) out.push(args[j]!);
  return out;
}

function concat(arrays: readonly Float64Array[]): Float64Array {
  const out = new Float64Array(arrays.reduce((n, a) => n + a.length, 0));
  let at = 0;
  for (const a of arrays) {
    out.set(a, at);
    at += a.length;
  }
  return out;
}

function main(args: string[]): number {
  const phoneFiles = option(args, "phone");
  const deskFiles = option(args, "desk");
  const [channelsFile] = option(args, "channels");
  const [outFile] = option(args, "out");
  if (phoneFiles.length === 0 || deskFiles.length === 0 || !channelsFile) {
    console.error("Usage: npm -w @eti/replay run align -- --phone <part1.wav> [...] --desk <desk.wav> [...] --channels <channels.json> [--out <bench.json>]");
    return 2;
  }

  const map = JSON.parse(readFileSync(channelsFile, "utf8")) as Record<string, string>;
  const unknown = Object.values(map).filter((name) => !(INSTRUMENTS as readonly string[]).includes(name));
  if (unknown.length > 0) {
    console.error(`Unknown instrument names in ${channelsFile}: ${unknown.join(", ")}. Use: ${INSTRUMENTS.join(", ")}`);
    return 2;
  }

  // The phone: each part is mono, but a stereo export is averaged the same way the app hears it.
  const phoneParts = phoneFiles.map((path) => {
    const read = fileEnergies(path, statSync(path).size);
    return sumEnergies(read.channels).map((e) => e / read.channels.length);
  });
  const phone = concat(phoneParts);

  const desk: DeskChannel[] = [];
  let deskRate = 0;
  for (const path of deskFiles) {
    const read = fileEnergies(path, statSync(path).size);
    if (deskRate && read.sampleRate !== deskRate) console.error(`Note: ${basename(path)} is at ${read.sampleRate} Hz, the others at ${deskRate} Hz. Hops are 10 ms in each, so this still lines up.`);
    deskRate ||= read.sampleRate;
    for (const energy of read.channels) desk.push({ instrument: map[String(desk.length + 1)] ?? null, energy });
  }
  const missing = Object.keys(map).filter((n) => Number(n) > desk.length || Number(n) < 1);
  if (missing.length > 0) console.error(`Note: channels ${missing.join(", ")} are in ${channelsFile} but the desk files have ${desk.length} channels.`);

  const alignment = align(onsetsFromEnergy(phone), onsetsFromEnergy(sumEnergies(desk.map((c) => c.energy))));
  const phoneSeconds = phone.length * HOP_SECONDS;
  const stretches = deskActivity(desk, phoneSeconds, alignment);

  console.log(`Phone: ${phoneFiles.length} file(s), ${(phoneSeconds / 60).toFixed(1)} min. Desk: ${desk.length} channels, ${((Math.max(...desk.map((c) => c.energy.length)) * HOP_SECONDS) / 60).toFixed(1)} min.`);
  // Phone time = desk time + offset, so a positive offset means the phone was already running when the desk started.
  const when = alignment.offsetSeconds >= 0 ? "before" : "after";
  console.log(`Offset: the phone recording started ${Math.abs(alignment.offsetSeconds).toFixed(3)} s ${when} the desk's. Clock drift: ${alignment.driftPpm.toFixed(0)} ppm.`);
  if (alignment.clarity < 1.5) {
    console.log(`Warning: the match is not clear (clarity ${alignment.clarity.toFixed(2)}, wanted 1.5 or more). Check that both recordings are of the same service before using these labels.`);
  } else console.log(`Match clarity: ${alignment.clarity.toFixed(2)} (1.5 or more is clear).`);
  const counts = new Map<string, number>();
  for (const s of stretches) for (const name of s.instruments) counts.set(name, (counts.get(name) ?? 0) + 1);
  console.log(`Stretches: ${stretches.length}, ${stretches.filter((s) => !s.covered).length} outside the desk recording.`);
  for (const [name, n] of [...counts].sort((a, b) => b[1] - a[1])) console.log(`  ${name}: playing in ${n}`);

  if (outFile) {
    const out = { made: new Date().toISOString(), phone: phoneFiles.map((p) => basename(p)), desk: deskFiles.map((p) => basename(p)), channels: map, alignment, stretches };
    writeFileSync(outFile, JSON.stringify(out, null, 1) + "\n");
    console.log(`Wrote ${outFile}`);
  }
  return 0;
}

process.exitCode = main(process.argv.slice(2));
