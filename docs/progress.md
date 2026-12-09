# Progress

A short running log. Newest first.

- 2026-12-09: Replay tool in tools/replay (WAV reader, block streaming, CLI) over a
  placeholder engine in packages/engine. A 4 s test file replays at about 800x real
  time. Next: web shell with the mic screen.
- 2026-12-09: DSP test signal generators in packages/dsp (sine, pink noise, impulse
  with known RT60, feedback tone with known growth), each tested against known
  answers. Next: replay script.
- 2026-12-09: Phase 0 started early. Monorepo skeleton, shared strict tsconfig, lint,
  Vitest stubs in every package, CI workflow and ADR 0001 (stack). Next: DSP test
  signal generators.
- 2026-12-09: Repository created. Plan, problem bank design, phase prompts and
  repo instructions added. Next: Phase 0 (Foundations).
