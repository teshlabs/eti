# Engine audit

Daniel asked whether the maths and the architecture are right. This is a first pass, written
16 December 2026. It says what I read, what I did not, and what I found. Nothing in packages/dsp,
packages/engine or packages/knowledge was changed for style. One real bug was found and fixed with
its failing test committed first (finding 1).

How to read it: "known answer" means the test compares against a number worked out independently
(an analytic formula, a published table, an exact count), not against the code's own output.

## Coverage of this pass

Read line by line: dsp fft, biquad, weighting, k-weighting, weighted-level, loudness, leq, bands,
band-analyser, spectrum; engine guard, ambient-floor, program-gate, clarity, room, tone, targets.

Not yet read line by line (only inventoried by test names, so I make no claim about them): dsp
feedback (detector, peaks, tracker), low-end, sibilance, band-filter, clarity/sti, balance (nmf,
shapes, trust), room (sweep, deconvolve, decay, response, measure, processing-test); engine decide,
situation, balance, service-log, report, watchdog, moment-tracker, instrument-tracker, pipeline,
states, phone-check, and all of packages/knowledge. decide.ts (651 lines) is the most important of
these and should be next.

## DSP

| Function | Claims | Tests | Known answers? | Notes |
| --- | --- | --- | --- | --- |
| createFft | Radix-2 forward FFT | cosine lands on one bin pair; size and length checks | Partly | I compared it and the real FFT against a naive DFT on random input: worst error 5e-14. That check is not in the suite; adding it is cheap (recommendation 1) |
| createRealFft | Half-size complex trick | input untouched, bad sizes; used by every spectrum test | Indirect | Correct per the DFT comparison above |
| hannWindow | Periodic Hann | start, peak, mean 0.5 | Yes | |
| Biquad, cascade, lowpass, highpass (RBJ) | Section maths, 3 dB at corner, 12 dB per octave | corner, slopes, real sine through filter | Yes | |
| weightingDb (analogue A and C) | IEC 61672 formula, 0 dB at 1 kHz | exactly 0 at 1 kHz | Partly | No test pins the IEC table values (for example A at 100 Hz is -19.1 dB) |
| weightingSections (digital) | Within class 1 to 10 kHz | 1 kHz exact; sine through filter matches analogue at 48 and 44.1 kHz | Yes at the tested points | See finding 2 |
| K-weighting | BS.1770 | equals published coefficients at 48 kHz; +0.7 dB at 997 Hz | Yes | Strongest test in the package |
| createLoudnessMeter | Momentary 400 ms, short-term 3 s, single channel, no gating | -3.01 LUFS for full-scale sine; -26.0 for -23 dBFS; 6 dB for half amplitude; block-split invariance | Yes | Before the first 400 ms it averages what exists, as documented |
| createLeqMeter | Energy average over 1, 10, 60 min with a 1 s ring | steady level; energy not dB (-10 and -40 gives -13); forgets after an hour; partial second | Yes | Good coverage of the awkward cases |
| createWeightedLevelMeter | Fast 0.125 s, Slow 1 s | sine at RMS; 63 percent in one time constant; A weighting | Yes | See finding 3 |
| fractionalOctaveBands | IEC 61260 base-10 | 1 kHz centre; 10^(1/10) spacing; shared edges | Yes | See finding 4 |
| bandPowers | Splits each bin by overlap | total power conserved; proportional share | Yes | |
| minReliableHz | 4 bins per band | falls as FFT grows | Weak | Only a direction, no number |
| createSpectrumAnalyser | Parseval scaling | white noise sums to mean square | Yes for noise | A sine between bins is claimed in the comment; the band-analyser test covers a 1 kHz sine |
| createBandAnalyser | Streaming, power smoothing | sine level; leakage; smoothing; block-split invariance | Yes | |

Not audited: see the list above.

## Engine decisions

| Decision | Claims | Tests | Known answers? | Notes |
| --- | --- | --- | --- | --- |
| Listen guard (clipping, silent, handling, covered) | Refuse to advise on bad input | guard.test.ts, 19 cases | Synthetic signals | Thresholds are tuned constants; see finding 5 |
| Ambient floor | 5th percentile of 100 ms A-weighted levels over 10 minutes | ambient-floor.test.ts | Yes | See question 4 |
| Program gate | Opens after 2 s of moment, level 12 dB over floor, something heard; closes after 5 s | program-gate.test.ts, 156 lines | Yes for the timing | The 12 dB and 0.6 score values are provisional |
| Clarity (STI) | Speech transmission index from echo and per-octave speech to noise | clarity.test.ts | Partly | STI maths lives in dsp/clarity/sti, not read. Words bands (0.60 and 0.45) follow IEC 60268-16 |
| Room summary | Echo, bass build-up, ringing risk, brightness | room.test.ts, end to end through a simulated room | Yes | Finding 1 (fixed) |
| Tone zones | Five zones against a target shape, 4 dB tolerance | tone.test.ts | Yes for the arithmetic | The target shape itself is a question for Daniel (question 1) |
| Loudness ranges per moment | dB(A) low and high per moment, 95 dB ceiling | decide.test.ts via situation | Arithmetic only | Question 2 |
| Balance targets | Each part's range under the reference | balance.test.ts | Arithmetic only | Question 3 |

## Findings

1. Real bug, fixed. `findPeaks` in engine/src/room.ts started its search at the third band and
   stopped two short of the end, because it demanded two neighbours on each side. The room response
   starts at 63 Hz, so a build-up on the 63 or 79 Hz band was never reported, although those are
   common room-mode frequencies and the summary's own comment says it looks from 50 Hz. The failing
   test was committed first (room.test.ts, "finds a bass build-up on the lowest bands"), then the
   fix: judge each band against the neighbours it has, needing at least two. The replay eval is
   unchanged (57 situations, 100 percent agreement, 0 unsafe). Worth your ears: the 63 Hz band now
   being eligible may flag rooms that used to read "none found". That is intended, but you should
   see it on a real room.
2. Digital A and C weighting loses accuracy as the sample rate falls. Measured against the analogue
   curve: at 48 kHz the error is -0.5 dB at 8 kHz and -1.2 dB at 10 kHz; at 44.1 kHz -0.7 and -1.5;
   at 22.05 kHz -5 dB at 8 kHz and -20 dB at 10 kHz. Phones run at 44.1 or 48 kHz, where it sits
   inside the class 1 limits, so this is not a bug today. If a phone ever opens the mic at 22.05 or
   16 kHz the A-weighted level silently reads wrong. Recommendation: refuse or warn below 32 kHz,
   with a test.
3. Weighted level meter starts from the power of the first sample, which after the weighting
   filter's start-up can be far from the true level. It settles within a time constant, and only the
   first second is affected. Low risk; flagging it because the comment calls the choice "not dragged
   up from zero" and does not mention the opposite error.
4. `fractionalOctaveBands(6, ...)` puts a centre at exactly 1 kHz. IEC 61260 centres for an even
   number of bands per octave sit half a band off, so these six-per-octave bands are not
   standard-conforming. Harmless unless a number is compared with a standard analyser.
5. Listen guard, "covered": the baseline of the high band's share is frozen while the mic reads as
   covered. If the room's sound genuinely changes (a bright band stops and a low voice speaks) and
   the high share falls more than 15 dB under the old baseline, the guard says covered and keeps
   saying it until the ratio comes back within 10 dB. I did not find a test for that sequence and
   did not produce a failing case, so this is a suspicion, not a bug. A test with a bright band
   followed by dull speech would settle it.

## Questions that need your ears

1. Tone target shape (tone.ts): Boom +3, Warmth +2, Body 0, Clarity -2, Air -8 dB, tolerance
   4 dB. The file itself says these are provisional. Do they match rooms you call balanced?
2. Loudness ranges per moment (targets.ts): speaking 70 to 82, worship 78 to 90, praise 82 to 94
   dB(A), and the 95 dB ceiling. Are these right for your church, and is "praise up to 94" too hot?
3. Balance ranges: band between 10 dB under and 1 dB under the main voice; backing 9 to 2 under;
   speaking at least 18 under. Do these sound right at the mixer?
4. Ambient floor: a floor counts as "quiet" only if the 5th percentile sits more than 6 dB under
   the median. In a room that is never quiet the gate relies on the recogniser alone (score 0.6 or
   more). Is 6 dB the right gap for a room with a constant fan?
5. Echo words: Low under 0.7 s, Medium to 1.2 s, High above. Does 1.2 s feel "High" in your hall?

## Recommendations

1. Add a DFT comparison test for both FFTs, and IEC table points for A weighting (100 Hz -19.1,
   1 kHz 0, 4 kHz +1.0, 8 kHz -1.1).
2. Guard against sample rates below 32 kHz in the weighting filters.
3. Read decide.ts, situation.ts and the feedback detector next; they decide what a volunteer is told.
