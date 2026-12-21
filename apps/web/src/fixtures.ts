// Every screen in a known state, one after another at phone width. Built only by `npm run build:fixtures`.
import { mount } from "svelte";
import "./app.css";
import { ZONES, roomLimitAdvice, type AnalysisFrame, type Card, type DecisionState } from "@eti/engine";
import type { InstrumentFrame } from "@eti/ml";
import { buildOtherProfile, getProfile } from "@eti/mixers";
import About from "./About.svelte";
import Settings from "./Settings.svelte";
import Home from "./Home.svelte";
import Live from "./Live.svelte";
import Mixer from "./Mixer.svelte";
import Setup from "./Setup.svelte";
import { defaultInputs, withCount } from "./lib/setup";
import { defaultMixer, withFamily, withOther } from "./lib/mixer-setup";
import { newSetup, type Setup as SetupRecord } from "./lib/setups";

import Gate from "./Gate.svelte";
import Profile from "./Profile.svelte";
import Soundcheck from "./Soundcheck.svelte";
import Calibrate from "./Calibrate.svelte";
import Teach from "./Teach.svelte";
import Learn from "./Learn.svelte";
import LearnCatalog from "./LearnCatalog.svelte";
import ReportsList from "./ReportsList.svelte";
import Report from "./Report.svelte";
import Gallery from "./ui/Gallery.svelte";
import { learnCatalog } from "./lib/learn-catalog";
import { learnFromProblem } from "./lib/learn";
import { createAccountService } from "./lib/accounts/service";
import { createMemoryStore } from "./lib/accounts/memory-store";
import type { Account, Venue } from "./lib/accounts/types";
import type { ServiceReport } from "@eti/engine";
import { writeThemeChoice } from "./theme/theme";

const noop = (): void => {};
const root = document.getElementById("fixtures") as HTMLElement;

// The theme and the phone width come from the address, so one build serves every contact sheet:
// /fixtures.html?theme=Light&w=412
const query = new URLSearchParams(location.search);
const theme = query.get("theme") === "Light" ? "Light" : "Dark";
const width = Number(query.get("w") ?? "360");
// ?layout=row lays the phones side by side, so one window shows the tops of several screens to compare.
if (query.get("layout") === "row") root.style.cssText = "display: flex; flex-wrap: wrap; gap: 0 24px; align-items: flex-start";
// ?zoom=2 draws the sheet twice as large, so a plain screenshot is sharp enough for a phone mockup.
const zoom = Number(query.get("zoom") ?? "1");
if (zoom > 0 && zoom !== 1) root.style.setProperty("zoom", String(zoom));
// ?only=live-fix,report draws just those screens, so a review can look at a few side by side.
const only = new Set((query.get("only") ?? "").split(",").filter((x) => x.length > 0));
document.documentElement.dataset["theme"] = theme;
// The store reads the saved choice, so the sheet saves the theme it was asked for; otherwise the
// Light sheet showed Dark ticked in Appearance and a sun on the switch, which the app never does.
writeThemeChoice(localStorage, theme);
// The app's own theme store sets the theme when a screen loads it; the sheet must keep the one it was asked for.
new MutationObserver(() => {
  if (document.documentElement.dataset["theme"] !== theme) document.documentElement.dataset["theme"] = theme;
}).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

function section(name: string, title: string, build: (target: HTMLElement) => unknown): void {
  if (only.size > 0 && !only.has(name)) return;
  const wrap = document.createElement("section");
  wrap.className = "fixture";
  wrap.dataset["name"] = name;
  const h = document.createElement("h2");
  h.textContent = title;
  h.style.cssText = "font: 600 14px 'Bricolage Grotesque', sans-serif; margin: 24px 0 8px; color: var(--dim)";
  const phone = document.createElement("div");
  phone.className = "phone";
  // The transform makes the docked bars (action bar, tab bar) sit at the bottom of this box rather than of the page.
  phone.style.cssText = `width: ${width}px; min-height: 740px; position: relative; transform: translateZ(0); background: var(--base); border: 1px solid var(--line)`;
  wrap.append(h, phone);
  root.append(wrap);
  void build(phone);
}

// A third-octave spectrum with a gentle slope, so the numbers panel has something real-looking to list.
const CENTRES = [50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000];
const levels = CENTRES.map((hz) => -38 - 7 * Math.log2(hz / 100));
// A spectrum sitting on each tone zone's target, so a "sounding good" screen does not show a heavy bass graph beside it.
const balancedLevels = CENTRES.map((hz) => -30 + (ZONES.find((z) => hz >= z.fromHz && hz < z.toHz)?.targetDb ?? -20) + (hz < 160 ? 1.5 : hz >= 5000 ? -1 : 0));

const frame = (over: Partial<AnalysisFrame> & { issues?: string[] } = {}): AnalysisFrame => {
  const { issues, ...rest } = over;
  return {
    timeSeconds: 40,
    guard: { confidence: 0.9, issues: issues ?? [], levelDbfs: -30 },
    loudness: { momentaryLufs: -34, shortTermLufs: -35 },
    level: { zSlowDbfs: -42, aSlowDbfs: -46, cSlowDbfs: -44 },
    leqFramesDbfs: [],
    speechBands: { centres: [], levelsDb: [] },
    leqA: { leq1: -47, leq10: -47, leq60: -47, coveredSeconds: 60 },
    bands: { centres: CENTRES, levelsDb: levels },
    lowEnd: { subDb: -60, sustainedDb: -62, peakDb: -55, punchDb: 4, kickCount: 0, coveredSeconds: 3 },
    sibilance: { sibilanceDb: -70, voiceDb: -60, ratioDb: -10 },
    feedback: { timeSeconds: 40, status: "clear", tones: [] },
    ...rest,
  } as unknown as AnalysisFrame;
};

const ringing = { timeSeconds: 40, status: "ringing", tones: [{ frequency: 2500, growthDbPerSecond: 12, levelDb: -20, ageSeconds: 3, state: "ringing" }] } as unknown as AnalysisFrame["feedback"];

function live(target: HTMLElement, f: AnalysisFrame, showNumbers: boolean, over: Record<string, unknown> = {}): void {
  const inputs = withCount(defaultInputs(), "keys", 1);
  mount(Live, {
    target,
    props: {
      frame: f,
      offsetDb: 100,
      setup: inputs,
      setupName: "Sunday service",
      showNumbers,
      onShowNumbers: noop,
      venue: "church",
      mainWord: "Main",
      mixer: defaultMixer(inputs),
      room: null,
      moment: null,
      instruments: null,
      recognition: "off",
      log: null,
      startDose: 0,
      restartCount: 0,
      watchdogState: "running",
      environment: { online: true, battery: null, charging: null, wakeLock: "held", visible: true, thermal: null } as never,
      micPermission: "granted",
      onNoticeAction: noop,
      onPickMoment: noop,
      onAutoMoment: noop,
      onStop: noop,
      onCalibrate: noop,
      // The app always passes this once a setup exists, so the pictures show the corner button a church will see.
      onEditSetup: noop,
      ...over,
    } as never,
  });
  // The app docks a 56 px tab bar over the bottom of a 740 px tall phone, so a dashed line at 684 px marks
  // what shows without scrolling. The review checks that the answer, level, feedback and hearing sit above it.
  const fold = document.createElement("div");
  fold.setAttribute("aria-hidden", "true");
  fold.style.cssText = "position: absolute; left: 0; right: 0; top: 684px; border-top: 1px dashed var(--faint); pointer-events: none";
  target.append(fold);
}

function card(problemId: string, state: Card["state"], over: Partial<Card> = {}): Card {
  const channel = problemId.includes("feedback") ? { n: 1, role: "vocal-lead", name: "Main voice" } : { n: 7, role: "keys", name: "Keyboard" };
  const instruction = problemId.includes("feedback") ? "Turn down the main voice." : "Bring the keyboard down a little.";
  return {
    problemId,
    title: "The keyboard is covering the voice",
    advice: { problemId, causeId: "c", fix: { control: "channel.fader", action: "down" }, amountDb: 3, limited: false, channel, symptom: "", instruction, where: `Channel ${channel.n}, ${channel.name}: the fader, about two finger-widths.`, numbers: "-3 dB on the fader", reason: problemId.includes("feedback") ? "The mic is hearing its own speaker near 2.5 kHz, and it is growing." : "It is covering the voice.", sentence: "", notes: [], steps: [] },
    severity: 2, confidence: 0.8, fixability: 1, score: 1, state, before: null, after: null, undo: null, doneAt: null, windowSeconds: null,
    ...over,
  } as Card;
}
const decided = (cards: Card[], status: DecisionState["status"]): DecisionState => ({ status, headline: "", note: "", cards, noKnob: [], log: [] });
// What the recogniser hears in a praise song: the surest first, and one family it is not sure of yet.
const heardBand: InstrumentFrame = {
  timeSeconds: 40,
  unknown: false,
  unsure: ["horns"],
  playing: [
    { id: "kit", depth: "instrument", confidence: 0.94, levelDb: -6, calibrated: true },
    { id: "electric-bass", depth: "instrument", confidence: 0.9, levelDb: -8, calibrated: true },
    { id: "lead-vocal", depth: "instrument", confidence: 0.86, levelDb: -4, calibrated: true },
    { id: "electric-guitar", depth: "instrument", confidence: 0.71, levelDb: -12, calibrated: true },
    { id: "shaker", depth: "instrument", confidence: 0.62, levelDb: -20, calibrated: true },
  ],
} as InstrumentFrame;
// What the room check reports when only the room's own noise is there: nothing named.
const heardRoom: InstrumentFrame = { timeSeconds: 40, unknown: false, unsure: [], playing: [], heard: "room-noise" };
const playing = frame({ level: { zSlowDbfs: -20, aSlowDbfs: -22, cSlowDbfs: -20 }, loudness: { momentaryLufs: -20, shortTermLufs: -21 }, leqA: { leq1: -22, leq10: -22, leq60: -23, coveredSeconds: 60 } } as Partial<AnalysisFrame>);
const praise = { moment: { moment: "worship", status: "confirmed", automatic: "worship", heldSeconds: 120, shares: { worship: 0.82, praise: 0.12, speaking: 0.03, "silence-crowd": 0.03 } } };

section("live-fix", "Live: a fix to do", (t) => live(t, playing, false, { ...praise, heardFrame: heardBand, preview: { decision: decided([card("keys-covering-vocals", "todo"), card("boomy-low-end", "todo")], "advice"), programPresent: true } }));
section("live-checking", "Live: checking a fix", (t) => live(t, playing, false, { ...praise, heardFrame: heardBand, preview: { decision: decided([card("keys-covering-vocals", "checking", { doneAt: 30, windowSeconds: 20 })], "checking"), programPresent: true } }));
section("live-helped", "Live: that helped", (t) => live(t, playing, false, { ...praise, heardFrame: heardBand, preview: { decision: decided([card("keys-covering-vocals", "helped", { before: -2, after: 3 })], "quiet"), programPresent: true } }));
section("live-no-change", "Live: no change", (t) => live(t, playing, false, { ...praise, heardFrame: heardBand, preview: { decision: decided([card("keys-covering-vocals", "no-change")], "quiet"), programPresent: true } }));
section("live-good", "Live: sounding good", (t) => live(t, { ...playing, bands: { centres: CENTRES, levelsDb: balancedLevels } } as AnalysisFrame, false, { ...praise, heardFrame: heardBand, preview: { decision: decided([], "quiet"), programPresent: true } }));
section("live-feedback-fix", "Live: feedback, with the fader to pull", (t) => live(t, frame({ feedback: ringing }), false, { heardFrame: heardBand, preview: { decision: decided([card("feedback-active", "todo")], "advice"), programPresent: true } }));
section("live-feedback", "Live: feedback ringing", (t) => live(t, frame({ feedback: ringing }), false));
section("live-waiting", "Live: waiting for the music", (t) => live(t, frame(), false));
section("live-numbers-fix", "Live: Show numbers on, a fix to do", (t) => live(t, playing, true, { ...praise, microphone: "48 kHz, one channel, phone processing off", heardFrame: heardBand, preview: { decision: decided([card("keys-covering-vocals", "todo")], "advice"), programPresent: true, metrics: { "band.vocal_cover_db": 4.6 } } }));
section("live-numbers-feedback", "Live: Show numbers on, feedback ringing", (t) => live(t, frame({ feedback: ringing }), true, { microphone: "48 kHz, one channel, phone processing off", heardFrame: heardBand, preview: { decision: decided([card("feedback-active", "todo")], "advice"), programPresent: true } }));
section("live-numbers-room-noise", "Live: Show numbers on, nothing playing (Room noise)", (t) => live(t, frame(), true, { heardFrame: heardRoom }));
section("live-not-calibrated", "Live: phone not calibrated yet", (t) => live(t, playing, false, { ...praise, offsetDb: null, heardFrame: heardBand, preview: { decision: decided([card("keys-covering-vocals", "todo")], "advice"), programPresent: true } }));
section("live-hold-still", "Live: hold the phone still", (t) => live(t, frame({ issues: ["handling"] }), false));

const setupRecord = (name: string, configured: boolean): SetupRecord => ({ ...newSetup(name, 1_700_000_000_000), configured });
const homeProps = (setups: SetupRecord[]) => ({
  setups,
  currentId: setups[0]?.id ?? "",
  mixerLine: "Behringer XR18",
  setupLine: "Main voice, keyboard",
  setupSaved: setups.length > 0 && setups[0]!.configured,
  roomLine: "Room not measured yet",
  hasRoom: false,
  asking: false,
  failure: "",
  lastNotes: { startedAt: 1_700_000_000_000, notes: ["Ring out the main voice mic before service. It rang twice near 2.5 kHz.", "Start the keyboard a little lower. It covered the voice in praise."] },
  resumable: false,
  batteryLow: false,
  onSoundcheck: noop,
  onListen: noop,
  onResume: noop,
  onFinishLeftover: noop,
  onSetup: noop,
  onOpenSetup: noop,
  onAddSetup: noop,
  onRenameSetup: noop,
  onCopySetup: noop,
  onDeleteSetup: noop,
});
section("home-no-setup", "Home: no setup yet", (t) => mount(Home, { target: t, props: { ...homeProps([setupRecord("My church", false)]), lastNotes: null } }));
section("home-one-setup", "Home: one setup", (t) => mount(Home, { target: t, props: homeProps([setupRecord("Sunday service", true)]) }));
section("home-venue-ready", "Home: venue first, room checked", (t) => mount(Home, { target: t, props: { ...homeProps([setupRecord("Sunday service", true)]), venueName: "Grace Chapel", onVenues: noop, hasRoom: true, roomLine: "Room checked" } }));
// The sentence comes from the engine with the same synthetic services its test uses, so the picture shows what a church would read.
section("home-room-limit", "Home: the room itself is the limit", (t) => {
  const tally = { durationSeconds: 5400, problemSeconds: { "pastor-speech-unclear": 600 }, rings: [] };
  const echo = { rt60Seconds: 2.2, rt60ByOctave: [125, 250, 500, 1000, 2000, 4000].map((centreHz) => ({ centreHz, rt60Seconds: 2.2 })), bassBuildUp: null, ringRisks: [], bassBalanceDb: 0, brightnessDb: 0, reliable: true, passesHeard: 3, centres: [], levelsDb: [] };
  const note = roomLimitAdvice(echo, [tally, tally, tally, tally, { ...tally, problemSeconds: {} }])?.sentence ?? "";
  mount(Home, { target: t, props: { ...homeProps([setupRecord("Sunday service", true)]), venueName: "Grace Chapel", onVenues: noop, hasRoom: true, roomLine: "Room checked", lastNotes: { startedAt: Date.UTC(2026, 11, 13, 9), notes: ["Feedback rang near 2.5 kHz. Keep that band down on the mic that rang, and check it early."] }, roomLimit: note } });
});
section("home-switcher", "Home: venue and setup switcher", async (t) => {
  mount(Home, { target: t, props: { ...homeProps([setupRecord("Sunday service", true), setupRecord("Youth night", true)]), venueName: "Grace Chapel", onVenues: noop, hasRoom: true, roomLine: "Room checked" } });
  await Promise.resolve();
  (t.querySelector(".switch") as HTMLButtonElement | null)?.click();
});
section("home-two-setups", "Home: two setups", (t) => mount(Home, { target: t, props: homeProps([setupRecord("Sunday service", true), setupRecord("Youth night", true)]) }));

section("setup", "Setup", (t) => mount(Setup, { target: t, props: { value: { ...newSetup("Sunday service", 1_700_000_000_000), inputs: withCount(defaultInputs(), "keys", 1) }, onChange: noop, onNext: noop, onBack: noop } }));

const inputs = defaultInputs();
const base = defaultMixer(inputs);
section("mixer-digital", "Mixer: digital", (t) => mount(Mixer, { target: t, props: { value: base, onChange: noop, onNext: noop, onBack: noop } }));
section("mixer-analog", "Mixer: analog", (t) => mount(Mixer, { target: t, props: { value: withFamily(base, getProfile("yamaha-mg")!), onChange: noop, onNext: noop, onBack: noop } }));
section("mixer-other", "Mixer: other", (t) => mount(Mixer, { target: t, props: { value: withOther(base, { kind: "analog", toneKnobs: 3, midSweeps: false, graphicEq: false }), onChange: noop, onNext: noop, onBack: noop } }));
void buildOtherProfile;

for (const [name, dev] of [["about", false], ["about-developer", true]] as const) {
  section(name, dev ? "About: developer mode" : "About", (t) =>
    mount(About, {
      target: t,
      props: {
        version: "0.1.0",
        developerMode: dev,
        balanceAdvice: false,
        onBalanceAdvice: noop,
        onEnableDeveloper: noop,
        onDisableDeveloper: noop,
        isNative: false,
        onBack: noop,
      },
    }),
  );
}

const settingsProps = (sound: "off" | "away") => ({
  account: null as Account | null,
  venueName: "Grace Chapel",
  onProfile: noop,
  setupName: "Sunday service",
  setupSaved: true,
  onSetup: noop,
  roomLine: "Room checked",
  onRoomCheck: noop,
  calibrated: false,
  onCalibrate: noop,
  alertPrefs: { vibration: true, sound },
  onAlertPrefs: noop,
  onTryAlert: noop,
  alertNote: "",
  showNumbers: false,
  onShowNumbers: noop,
  isNative: true,
  updateVersion: "202612180900-abc1234",
  nativeVersion: "1.0",
  updateChecked: "Today at 09:00",
  updateMessage: "",
  updateChecking: false,
  onCheckUpdate: noop,
  usageOn: false,
  usageCount: 0,
  usageMessage: "",
  onUsageToggle: noop,
  onUsageShare: noop,
  onUsageDelete: noop,
  version: "0.1.0",
  onAbout: noop,
});


// More Live states: each is a state a volunteer can really meet.
section("live-mic-denied", "Live: microphone blocked", (t) => live(t, frame(), false, { micPermission: "denied" }));
section("live-battery-low", "Live: battery low", (t) => live(t, frame(), false, { environment: { online: true, battery: { level: 0.1, charging: false }, wakeLock: "held", visible: true, thermal: null } }));
section("live-offline", "Live: offline", (t) => live(t, frame(), false, { environment: { online: false, battery: null, wakeLock: "held", visible: true, thermal: null } }));

section("gate-welcome", "Welcome", (t) => {
  mount(Gate, { target: t, props: { svc: createAccountService({ store: createMemoryStore() }), hasVenue: false, onDone: noop } });
});
for (const [name, label, button] of [
  ["gate-signin", "Sign in", "Sign in with email"],
  ["gate-create", "Create an account", "Create an account"],
] as const) {
  section(name, label, async (t) => {
    mount(Gate, { target: t, props: { svc: createAccountService({ store: createMemoryStore() }), hasVenue: false, onDone: noop } });
    await Promise.resolve();
    [...t.querySelectorAll("button")].find((b) => b.textContent?.includes(button))?.click();
  });
}

const account: Account = { id: "a1", name: "Grace Mensah", email: "grace@example.org", method: "email", password: null, createdAt: 1_700_000_000_000 };
const venue = (id: string, name: string, kind: Venue["kind"]): Venue => ({ id, ownerId: "a1", name, kind, mainWord: "Main", room: null, calibration: null, createdAt: 1_700_000_000_000, updatedAt: 1_700_000_000_000 });
const venues = [venue("v1", "Grace Chapel", "church"), venue("v2", "Community hall", "hall")];
const profile = (acc: Account | null) => ({ account: acc, venues, currentVenueId: "v1", storageProblem: "", onSwitchVenue: noop, onAddVenue: noop, onRenameVenue: noop, onCopyVenue: noop, onDeleteVenue: noop, onSignOut: noop, onDeleteAccount: noop, onSignIn: noop, onBack: noop });
section("profile", "Profile", (t) => mount(Profile, { target: t, props: { ...profile(account), setupName: "Sunday service", onEditSetup: noop } }));
section("profile-guest", "Profile: guest", (t) => mount(Profile, { target: t, props: profile(null) }));
section("settings", "Settings", (t) => mount(Settings, { target: t, props: { ...settingsProps("off"), account } }));
section("settings-sound", "Settings: alert sound when away", (t) => mount(Settings, { target: t, props: { ...settingsProps("away"), account: null } }));

section("soundcheck", "Soundcheck", (t) => mount(Soundcheck, { target: t, props: { saved: null, onResult: noop, onStartListening: noop, onTeach: noop, onBack: noop } }));
section("calibrate", "Calibrate", (t) => mount(Calibrate, { target: t, props: { current: null, onSaved: noop, onBack: noop } }));
section("teach", "Teach Etí your band", (t) => mount(Teach, { target: t, props: { mixer: base, saved: null, onDone: noop, onBack: noop } }));

const firstProblem = learnCatalog()[0]?.problems[0];
section("learn-catalog", "Learn", (t) => mount(LearnCatalog, { target: t, props: { onOpen: noop } }));
if (firstProblem) section("learn-topic", "Learn: one topic", (t) => mount(Learn, { target: t, props: { topic: learnFromProblem(firstProblem), onBack: noop } }));

const service = (n: number, headline: string, share: number | null) => ({ id: 1_700_000_000_000 + n, startedAt: 1_700_000_000_000 - n * 604_800_000, durationSeconds: 5400, headline, inRangeShare: share });
section("reports-empty", "Reports: none yet", (t) => mount(ReportsList, { target: t, props: { services: [], onOpen: noop } }));
section("reports-list", "Reports", (t) => mount(ReportsList, { target: t, props: { services: [service(0, "A steady service. Voice was clear.", 0.82), service(1, "Two rings near 2.5 kHz.", 0.64), service(2, "Not enough music to judge.", null)], onOpen: noop } }));

const report: ServiceReport = {
  startedAt: 1_700_000_000_000,
  durationSeconds: 5400,
  calibrated: false,
  headline: "A steady service. Voice was clear.",
  summary: "The room stayed in a good range for most of the service.",
  // The same four the engine builds (packages/engine/src/report.ts), so the sheet shows the real layout.
  stats: [
    { label: "In the good range", value: "82%" },
    { label: "Loudest", value: "90 dB" },
    { label: "Fixes that helped", value: "2 of 3" },
    { label: "Feedback rang", value: "Once" },
  ],
  series: Array.from({ length: 60 }, (_, i): [number, number] => [i * 90, (i < 17 ? 87 : i < 30 ? 83 : 76) + 3 * Math.sin(i / 2.5)]),
  segments: [
    { moment: "praise", label: "Praise", from: 0, to: 1500, range: { low: 82, high: 92 } },
    { moment: "worship", label: "Worship", from: 1500, to: 2700, range: { low: 78, high: 88 } },
    { moment: "speaking", label: "Sermon", from: 2700, to: 5400, range: { low: 70, high: 80 } },
  ],
  loudest: { t: 360, db: 90 },
  loudestSentence: "Loudest at 6 min, during praise.",
  fixes: [
    { t: 540, what: "Bring the keyboard down a little.", result: "Helped" },
    { t: 1200, what: "Feedback. Turn down the main voice now.", result: "Helped" },
    { t: 3100, what: "Bring the main voice up a little.", result: "No change" },
  ],
  rings: [{ t: 1200, hz: 2500 }],
  nextSunday: ["Ring out the main voice mic before service.", "Start the keyboard a little lower."],
  ears: { fraction: 0.4, word: "Safe", sentence: "Ears used 40% of a safe day. Safe." },
  inRangeShare: 0.82,
};
section("report", "Report", (t) => mount(Report, { target: t, props: { report, churchName: "Grace Chapel", onDone: noop } }));

section("gallery", "Component library", (t) => mount(Gallery, { target: t, props: {} }));
