// Every screen in a known state, one after another at phone width. Built only by `npm run build:fixtures`.
import { mount } from "svelte";
import "./app.css";
import type { AnalysisFrame } from "@eti/engine";
import { buildOtherProfile, getProfile } from "@eti/mixers";
import About from "./About.svelte";
import KitSheet from "./ui/KitSheet.svelte";
import Home from "./Home.svelte";
import Live from "./Live.svelte";
import Mixer from "./Mixer.svelte";
import Setup from "./Setup.svelte";
import { defaultInputs, withCount } from "./lib/setup";
import { defaultMixer, withFamily, withOther } from "./lib/mixer-setup";
import { newSetup, type Setup as SetupRecord } from "./lib/setups";

const noop = (): void => {};
const root = document.getElementById("fixtures") as HTMLElement;

function section(name: string, title: string, build: (target: HTMLElement) => void): void {
  const wrap = document.createElement("section");
  wrap.className = "fixture";
  wrap.dataset["name"] = name;
  const h = document.createElement("h2");
  h.textContent = title;
  h.style.cssText = "font: 600 14px Inter, sans-serif; margin: 24px 0 8px; color: #8a8980";
  const phone = document.createElement("div");
  phone.className = "phone";
  phone.style.cssText = "width: 390px; max-width: 390px; background: #0e0e0c; border: 1px solid #2c2c28; overflow: hidden";
  wrap.append(h, phone);
  root.append(wrap);
  build(phone);
}

// A third-octave spectrum with a gentle slope, so the numbers panel has something real-looking to list.
const CENTRES = [50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000];
const levels = CENTRES.map((hz) => -38 - 7 * Math.log2(hz / 100));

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

function live(target: HTMLElement, f: AnalysisFrame, showNumbers: boolean): void {
  const inputs = withCount(defaultInputs(), "keys", 1);
  mount(Live, {
    target,
    props: {
      frame: f,
      offsetDb: null,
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
    },
  });
}

section("live-feedback", "Live: feedback ringing", (t) => live(t, frame({ feedback: ringing }), false));
section("live-waiting", "Live: waiting for the music", (t) => live(t, frame(), false));
section("live-numbers-room-noise", "Live: Show numbers on, nothing playing (Room noise)", (t) => live(t, frame(), true));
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
  onAbout: noop,
  onOpenSetup: noop,
  onAddSetup: noop,
  onRenameSetup: noop,
  onCopySetup: noop,
  onDeleteSetup: noop,
});
section("home-no-setup", "Home: no setup yet", (t) => mount(Home, { target: t, props: { ...homeProps([setupRecord("My church", false)]), lastNotes: null } }));
section("home-one-setup", "Home: one setup", (t) => mount(Home, { target: t, props: homeProps([setupRecord("Sunday service", true)]) }));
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
        showNumbers: true,
        onShowNumbers: noop,
        onEnableDeveloper: noop,
        onDisableDeveloper: noop,
        onCalibrate: noop,
        calibrated: false,
        usageOn: false,
        usageCount: 0,
        usageMessage: "",
        onUsageToggle: noop,
        onUsageShare: noop,
        onUsageDelete: noop,
        isNative: false,
        updateVersion: "builtin",
        nativeVersion: "0.0.0-debug.1",
        updateChecked: "Never",
        updateMessage: "",
        updateChecking: false,
        onCheckUpdate: noop,
        onBack: noop,
      },
    }),
  );
}

// The design kit assembled into the pictured screens, in every theme, to hold against docs/design/v2/reference.
// LiveNumbers has no fixture here: the shipped app keeps "Show numbers" as an additive panel on the
// resting Live screen (PR 4), not the picture's full-screen takeover, so there is no real state to check
// it against; building one only for this suite would make the proof pass for a screen the app never shows.
for (const theme of ["Bone", "Paper", "Linen", "Mono"]) {
  for (const screen of ["Main", "LiveFix", "LiveFeedback", "Home", "Setup"] as const) {
    const wrap = document.createElement("section");
    wrap.className = "fixture kit";
    wrap.dataset["name"] = `kit-${theme}-${screen}`;
    root.append(wrap);
    mount(KitSheet, { target: wrap, props: { screen, theme } });
  }
}
