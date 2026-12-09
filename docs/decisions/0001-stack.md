# 0001: Stack

Date: 2026-12-09. Status: accepted.

## Decision

- One npm-workspaces monorepo, TypeScript strict everywhere, Vitest for tests, ESLint
  with typescript-eslint, GitHub Actions for CI.
- UI: Svelte 5 and Vite as an installable PWA.
- DSP: pure TypeScript in `packages/dsp`, run in an AudioWorklet; hot paths move to
  Rust/WASM only when profiling demands it.
- Hosting: Cloudflare Workers static assets, with the Claude API key held only in a
  Worker secret (`workers/brain`).
- Android later through Capacitor with a microphone foreground service.

## Why

- One developer, 15 to 20 hours a week: one language and one toolchain from DSP to UI
  keeps context switching low.
- A pure TypeScript core with no browser imports (enforced by lint) runs the same in
  unit tests, the replay tool and the Android app, so the engine can be tested without
  being in a church.
- Svelte 5 compiles to small bundles, which matters on mid-range Android phones.
- Cloudflare is already used for teshlabs/site, so deploys and previews are familiar.
- Audio never leaves the device; the only server code is the reasoner Worker, which
  receives numbers, never audio.

## Consequences

- Rust/WASM is deferred. If the audio-thread budget (plan section 11) is missed, a
  new record will supersede this one for the hot paths.
- `training/` holds notebooks only and is not an npm workspace.
- `no any` and no-browser-API rules are lint errors in dsp, engine and knowledge.
