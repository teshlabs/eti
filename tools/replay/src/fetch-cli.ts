#!/usr/bin/env -S npx tsx
import { downloadRemote, listRemote } from "./remote";

const USAGE = `Usage:
  npm -w @eti/replay run fetch -- list [prefix]
  npm -w @eti/replay run fetch -- get <name> [folder]     (folder defaults to .recordings)
  npm -w @eti/replay run fetch -- all [prefix] [folder]

Needs ETI_RECORDINGS_URL. Set ETI_RECORDINGS_TOKEN on your own machine; in the cloud
session the proxy supplies it.`;

async function main(args: string[]): Promise<number> {
  const baseUrl = process.env["ETI_RECORDINGS_URL"];
  const [command, a, b] = args;
  if (!baseUrl || !command) {
    console.error(USAGE);
    return 2;
  }
  const options = { baseUrl, token: process.env["ETI_RECORDINGS_TOKEN"] };

  if (command === "list") {
    for (const o of await listRemote(options, a ?? "")) console.log(`${String(o.size).padStart(11)}  ${o.uploaded}  ${o.key}`);
    return 0;
  }
  if (command === "get" && a) {
    const result = await downloadRemote(options, a, b ?? ".recordings");
    console.log(`${result.skipped ? "Already have" : "Saved"} ${result.path}`);
    return 0;
  }
  if (command === "all") {
    for (const o of await listRemote(options, a ?? "")) {
      const result = await downloadRemote(options, o.key, b ?? ".recordings");
      console.log(`${result.skipped ? "Already have" : "Saved"} ${result.path}`);
    }
    return 0;
  }
  console.error(USAGE);
  return 2;
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    // The message names the step and status only; it never contains the token.
    console.error(error instanceof Error ? error.message : "Failed");
    process.exitCode = 1;
  },
);
