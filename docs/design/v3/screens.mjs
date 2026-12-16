// Etí design v3 proposal: every screen as markup, themed by the v2 tokens (docs/design/v2/tokens.json).
// Direction: flat surfaces and hairlines instead of gradient glass, large titles that collapse on
// scroll, grouped lists, a docked tab bar, uppercase instrument labels, and one place where colour
// and glow carry meaning: Live's status. Words are the app's own plain ones.

const I = {
  live: "M3 12h3l3-7 4 14 3-9 2 2h3",
  setup: "M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M14 4v4M8 10v4M16 16v4",
  learn: "M5 4h9a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h9",
  reports: "M5 20V10M12 20V4M19 20v-7",
  chev: "M9 5l7 7-7 7",
  back: "M15 5l-7 7 7 7",
  check: "M5 12l5 5 9-10",
  mic: "M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM6 11a6 6 0 0 0 12 0M12 17v4",
  plus: "M12 5v14M5 12h14",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5",
  warn: "M12 4l9 16H3zM12 10v5M12 17.5v.5",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  close: "M6 6l12 12M18 6L6 18",
  play: "M8 5l11 7-11 7z",
  share: "M12 4v12M7 9l5-5 5 5M5 14v5h14v-5",
};
const svg = (p, s = 22, w = 1.8) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"><path d="${p}"/></svg>`;

const tabs = [["live", "Live"], ["setup", "Setup"], ["learn", "Learn"], ["reports", "Reports"]];
const tabBar = (active) => `<nav class="tabs">${tabs.map(([id, label]) => `<div class="tab${id === active ? " on" : ""}">${svg(I[id])}<span>${label}</span></div>`).join("")}</nav>`;

/** A screen with a large title (the collapsed form is shown by `collapsed`) and an optional docked tab bar. */
const page = ({ title, sub = "", tab = null, body, collapsed = false, back = null, action = "", footer = "" }) => `
<div class="screen">
  <div class="status"></div>
  ${back !== null || collapsed ? `<header class="bar${collapsed ? " solid" : ""}">${back !== null ? `<span class="bk">${svg(I.back, 24)}${back}</span>` : "<span></span>"}${collapsed ? `<b>${title}</b>` : ""}<span class="act">${action}</span></header>` : ""}
  <main class="scroll${tab ? " withtabs" : ""}${footer ? " withfoot" : ""}">
    ${collapsed ? "" : `<div class="large"><h1>${title}</h1>${sub ? `<p class="sub">${sub}</p>` : ""}</div>`}
    ${body}
  </main>
  ${footer ? `<div class="foot">${footer}</div>` : ""}
  ${tab ? tabBar(tab) : ""}
</div>`;

const group = (label, rows, note = "") => `<section class="grp">${label ? `<h2>${label}</h2>` : ""}<div class="list">${rows.join("")}</div>${note ? `<p class="note">${note}</p>` : ""}</section>`;
const row = (title, detail = "", end = "chev", extra = "") => `<div class="row"><div class="rt"><b>${title}</b>${detail ? `<span>${detail}</span>` : ""}</div>${extra}${end === "chev" ? `<i class="ch">${svg(I.chev, 18)}</i>` : end === "" ? "" : `<em>${end}</em>`}</div>`;
const toggle = (title, detail, on) => `<div class="row"><div class="rt"><b>${title}</b>${detail ? `<span>${detail}</span>` : ""}</div><div class="sw${on ? " on" : ""}"><i></i></div></div>`;
const btn = (label, kind = "primary", w = "") => `<button class="btn ${kind}" style="${w}">${label}</button>`;
const seg = (items, on) => `<div class="seg">${items.map((x, i) => `<span class="${i === on ? "on" : ""}">${x}</span>`).join("")}</div>`;
const meter = (pos, flag = false) => `<div class="meter"><i class="zone"></i><i class="dot${flag ? " flag" : ""}" style="left:${pos}%"></i></div>`;
const strip = (label, word, pos, flag) => `<div class="strip"><span class="lab">${label}</span><b class="${flag ? "flag" : ""}">${word}</b>${meter(pos, flag)}</div>`;
const skeleton = (n, h = 56) => Array.from({ length: n }, () => `<div class="skel" style="height:${h}px"></div>`).join("");
const empty = (title, text, action) => `<div class="empty"><div class="eico">${svg(I.reports, 28)}</div><b>${title}</b><p>${text}</p>${action ?? ""}</div>`;
const sheetOver = (inner, behind) => `${behind}<div class="scrim"></div><div class="sheet"><i class="grab"></i>${inner}</div>`;

/** The Live status band: the one place where colour and glow carry meaning. */
const liveTop = (state, moment = "Worship") => `<div class="livetop"><span class="dotlive ${state}"></span><span class="who">Main church</span><span class="mom">${moment}</span></div>`;

export const SCREENS = {
  Home: () => page({ title: "Main church", sub: "Behringer XR18, 11 inputs, room checked", tab: "live", action: svg(I.sun),
    body: `<div class="pad">${btn(svg(I.live, 22) + " Start listening", "primary big")}<p class="hint">Put the phone where the people sit.</p></div>
      ${group("Before next Sunday", [row("Ring out the main voice mic", "It rang twice near 2.5 kHz at the last service", ""), row("Start the keyboard a little lower", "It covered the voice in praise", "")])}
      ${group("Setup", [row("Main church", "In use, Behringer XR18", "Change"), ])}` }),
  HomeSwitcher: () => sheetOver(`<h3>Setups</h3>${group("", [row("Main church", "Behringer XR18, 11 inputs", `<span class="tick">${svg(I.check, 20, 2.4)}</span>`, ""), row("Youth hall", "Yamaha MG10XU, 6 inputs", ""), row("Chapel", "Not set up yet", "")])}
      <div class="sheetacts">${btn("New setup", "ghost")}${btn("Rename", "ghost")}${btn("Copy", "ghost")}${btn("Delete", "danger")}</div>`,
      SCREENS.Home()),
  LiveGood: () => `<div class="screen"><div class="status"></div>${liveTop("good")}
    <main class="scroll withtabs live"><div class="verdict good"><small>NOW</small><h1>Sounding good.</h1><p>Nothing to change. Etí is listening.</p><div class="lvl"><span>78 dB</span><i><u style="width:62%"></u></i><span>Right for worship</span></div></div>
    ${group("The room", [strip("How loud", "Just right", 50), strip("The voice", "Clear", 56), strip("The band", "Balanced", 47), strip("Low end", "Right", 52)])}</main>${tabBar("live")}</div>`,
  LiveFix: () => `<div class="screen"><div class="status"></div>${liveTop("fix")}
    <main class="scroll withtabs live"><div class="verdict fix"><small>DO THIS NOW</small><h1>Reduce the keyboard a little.</h1><p>The keyboard is covering the voice.</p>
      <div class="where"><div class="fader"><i></i></div><div><span>Where</span><b>Channel 7, Keyboard</b><span>The fader, down a finger-width</span></div></div>
      <div class="two">${btn("I did it", "primary")}${btn("Show me where", "ghost")}</div></div>
    ${group("The room", [strip("How loud", "Just right", 49), strip("The voice", "Buried", 22, true), strip("The band", "Keyboard high", 84, true), strip("Low end", "Right", 52)])}</main>${tabBar("live")}</div>`,
  LiveFeedback: () => `<div class="screen"><div class="status"></div>${liveTop("feedback")}
    <main class="scroll withtabs live"><div class="verdict feedback"><small>RINGING AT 2.5 KHZ</small><h1>Pull the main voice down now.</h1><p>The mic is feeding back.</p>
      <div class="where"><div class="fader"><i style="top:6px"></i></div><div><span>Where</span><b>Channel 1, Main voice</b><span>The fader, down two finger-widths</span></div></div>
      <div class="two">${btn("I did it", "primary")}${btn("Mute it", "ghost")}</div></div></main>${tabBar("live")}</div>`,
  LiveNumbers: () => `<div class="screen"><div class="status"></div>${liveTop("good")}
    <main class="scroll withtabs live"><div class="verdict good compact"><small>NOW</small><h1>Sounding good.</h1></div>
    ${group("Numbers", [row("Level now", "", "78 dB(A)"), row("Last minute", "", "76 dB(A)"), row("Last 10 minutes", "", "77 dB(A)"), row("Peak low end", "", "-35 dBFS"), row("Kicks counted", "", "14"), row("Speech clarity", "", "0.64")])}
    <div class="rta"><svg viewBox="0 0 350 110" preserveAspectRatio="none"><path d="M0 70 C30 60 50 40 80 44 S130 60 160 50 S220 30 250 46 S310 70 350 84" fill="none" stroke="currentColor" stroke-width="2"/></svg><div class="axis"><span>50</span><span>500</span><span>5k</span><span>20k</span></div></div></main>${tabBar("live")}</div>`,
  Setup: () => page({ title: "Setup", sub: "Step 1 of 3. What is on your mixer?", tab: null, back: "Home",
    body: `<div class="steps"><i class="on"></i><i></i><i></i></div>${group("Voices", [row("Main voice", "Always on", `<span class="stepper fixed">1</span>`, ""), row("Backing voices", "", stepper(2), ""), row("Choir", "", stepper(0), "")])}${group("Drums", [row("Kick", "", stepper(1), ""), row("Snare", "", stepper(1), ""), row("Overheads", "", stepper(2), "")])}${group("Keys", [row("Keyboard or piano", "", stepper(1), "")])}`,
    footer: btn("Next, your mixer", "primary", "width:100%") }),
  SetupMixer: () => page({ title: "Your mixer", sub: "Step 2 of 3", back: "Inputs",
    body: `<div class="steps"><i class="on"></i><i class="on"></i><i></i></div>${group("Model", [row("Behringer", "Brand", "XR18"), row("Channels", "", "18")])}${group("How you mix", [row("Faders", "Move the fader", ""), row("Sends to the speakers", "Main L R", "")])}`,
    footer: btn("Next, soundcheck", "primary", "width:100%") }),
  Soundcheck: () => page({ title: "Soundcheck", sub: "Step 3 of 3. Let Etí hear the room", back: "Mixer",
    body: `<div class="steps"><i class="on"></i><i class="on"></i><i class="on"></i></div><div class="pad"><div class="orbwrap"><div class="orb"><i></i><i></i></div></div><h3 class="cen">Playing a test tone</h3><p class="hint">Keep the room quiet and the phone still. About 30 seconds.</p></div>${group("Passes", [row("Pass 1", "Heard", `<span class="tick">${svg(I.check, 20, 2.4)}</span>`, ""), row("Pass 2", "Listening", "..."), row("Pass 3", "Waiting", "")])}`,
    footer: btn("Skip the room check", "ghost", "width:100%") }),
  SoundcheckResult: () => page({ title: "Room checked", sub: "Results are reliable", back: "Mixer",
    body: `${group("What Etí found", [row("Echo in the hall", "", "Medium, 1.0 s"), row("Bass build-up", "", "Around 80 Hz", `<span class="flag">Look at this</span>`), row("Ringing risk", "", "2.5 kHz"), row("Top end", "", "Normal")])}<p class="note pad">3 of 3 passes matched.</p>`,
    footer: btn("Start listening", "primary", "width:100%") }),
  Calibrate: () => page({ title: "Calibrate", sub: "Make the numbers match a real meter", back: "About",
    body: `<div class="pad"><div class="bignum"><b>82.0</b><span>dB(A) on your meter</span></div></div>${group("How", [row("1", "Hold your phone next to the meter", ""), row("2", "Play pink noise from the desk", ""), row("3", "Type what the meter shows", "")])}${group("Reading", [row("Etí hears", "", "-24.5 dBFS"), row("Offset", "", "106.5 dB")])}`,
    footer: btn("Save", "primary", "width:100%") }),
  Mixer: () => page({ title: "Mixer", sub: "Behringer XR18", back: "Setup",
    body: `${group("Where things are", [row("Channel 1", "Main voice", ""), row("Channel 2", "Backing voice", ""), row("Channel 7", "Keyboard", ""), row("Channel 9", "Kick", "")])}${group("Change", [row("Pick another mixer", "", "")])}` }),
  Learn: () => page({ title: "Learn", sub: "What Etí knows about", tab: "learn",
    body: `${group("Voice", [row("Voice is buried", "", ""), row("Voice is harsh", "", ""), row("Sibilance", "", "")])}${group("Band", [row("Keyboard covers the voice", "", ""), row("Bass is boomy", "", ""), row("Kick has no punch", "", `<span class="note2">Not measured yet</span>`)])}${group("Room", [row("Feedback", "", ""), row("Too much echo", "", "")])}` }),
  LearnTopic: () => page({ title: "Voice is buried", collapsed: true, back: "Learn",
    body: `<div class="pad article"><small class="cap">WHAT YOU HEAR</small><h1>The voice is buried</h1><p>The words are hard to follow because the band is louder than the voice in the same part of the sound.</p><small class="cap">WHAT TO DO</small><ol><li>Bring the band down a finger-width.</li><li>Cut the low mids on the voice a little.</li><li>Check again after a verse.</li></ol></div>` }),
  Teach: () => page({ title: "Teach Etí your band", sub: "Play the band alone, one part at a time", back: "Home",
    body: `${group("Parts", [row("Keyboard", "Taught", `<span class="tick">${svg(I.check, 20, 2.4)}</span>`, ""), row("Drums", "Listening, 12 s left", "..."), row("Bass guitar", "Not yet", ""), row("Voice", "Not yet", "")])}<div class="pad"><div class="rta short"><svg viewBox="0 0 350 70" preserveAspectRatio="none"><path d="M0 50 C40 20 70 60 110 30 S190 55 230 22 S310 48 350 36" fill="none" stroke="currentColor" stroke-width="2"/></svg></div></div>`,
    footer: btn("Done", "primary", "width:100%") }),
  Mark: () => page({ title: "Mark a moment", sub: "Tell Etí what is happening", back: "Live",
    body: `${group("Now", [row("Worship", "", `<span class="tick">${svg(I.check, 20, 2.4)}</span>`, ""), row("Praise", "", ""), row("Prayer", "", ""), row("Speaking", "", ""), row("Offering", "", "")], "Etí normally hears this by itself.")}` }),
  Labelling: () => page({ title: "Labelling", sub: "Developer tool. Say what you hear in a clip", back: "About",
    body: `<div class="pad"><div class="clip"><span>${svg(I.play, 22)}</span><i><u style="width:40%"></u></i><em>0:12 / 0:30</em></div></div>${group("What is in it", [toggle("Singing", "", true), toggle("Speech", "", false), toggle("Keyboard", "", true), toggle("Drums", "", false)])}`,
    footer: btn("Save label", "primary", "width:100%") }),
  Recordings: () => page({ title: "Recordings", sub: "Kept on this phone only", back: "About",
    body: `${group("Saved", [row("Sunday 14 Dec", "43 min, 38 MB", ""), row("Sunday 7 Dec", "51 min, 46 MB", "")], "Audio never leaves this phone.")}<div class="pad">${btn("Delete all recordings", "danger", "width:100%")}</div>` }),
  Reports: () => page({ title: "Reports", sub: "Past services", tab: "reports",
    body: `${group("December", [row("Sun 14 Dec", "43 min", "82 percent good"), row("Sun 7 Dec", "51 min", "74 percent good"), row("Sun 30 Nov", "47 min", "69 percent good")])}${group("November", [row("Sun 23 Nov", "49 min", "77 percent good"), row("Sun 16 Nov", "44 min", "80 percent good")])}` }),
  ReportsScrolled: () => page({ title: "Reports", collapsed: true, tab: "reports",
    body: `<div style="height:8px"></div>${group("November", [row("Sun 23 Nov", "49 min", "77 percent good"), row("Sun 16 Nov", "44 min", "80 percent good"), row("Sun 9 Nov", "52 min", "71 percent good"), row("Sun 2 Nov", "46 min", "83 percent good")])}${group("October", [row("Sun 26 Oct", "48 min", "79 percent good"), row("Sun 19 Oct", "50 min", "75 percent good")])}` }),
  ReportsSwipe: () => page({ title: "Reports", sub: "Past services", tab: "reports",
    body: `<section class="grp"><h2>December</h2><div class="list"><div class="swrow"><div class="row"><div class="rt"><b>Sun 14 Dec</b><span>43 min</span></div><em>82 percent good</em></div><div class="swipeact"><span>Share</span><span class="del">Delete</span></div></div>${row("Sun 7 Dec", "51 min", "74 percent good")}${row("Sun 30 Nov", "47 min", "69 percent good")}</div><p class="note">Swipe a service left to share or delete it.</p></section>` }),
  ReportsEmpty: () => page({ title: "Reports", sub: "Past services", tab: "reports", body: empty("No services yet", "A service appears here once it has run for a minute or more.", btn("Start listening", "ghost")) }),
  ReportsLoading: () => page({ title: "Reports", sub: "Past services", tab: "reports", body: `<div class="pad skels">${skeleton(5)}</div>` }),
  ReportsError: () => page({ title: "Reports", sub: "Past services", tab: "reports", body: `<div class="empty err"><div class="eico">${svg(I.warn, 28)}</div><b>Reports could not load</b><p>Nothing was lost. Your services are still on this phone.</p>${btn("Try again", "ghost")}</div>` }),
  Report: () => page({ title: "Sunday 14 Dec", collapsed: true, back: "Reports", action: svg(I.share),
    body: `<div class="pad"><div class="bignum"><b>82<small>%</small></b><span>of the service sounded good, 43 min</span></div></div>${group("Moments", [row("Worship", "21 min", "88 percent"), row("Praise", "9 min", "71 percent"), row("Speaking", "13 min", "84 percent")])}${group("What to do next", [row("Ring out the main voice mic", "It rang twice near 2.5 kHz", ""), row("Start the keyboard a little lower", "It covered the voice in praise", "")])}${group("Levels", [row("Average", "", "81 dB(A)"), row("Loudest minute", "", "93 dB(A)")])}` }),
  Appearance: () => page({ title: "Appearance", sub: "How Etí looks", back: "About",
    body: `${group("Theme", [themeRow("Graphite and bone", "Default. Warm charcoal and soft cream.", true, "#151412", "#e8dcc4"), themeRow("Paper and ink", "Cream and black ink, for bright halls.", false, "#f3eee4", "#1c1a17"), themeRow("Linen and olive", "Off-white and deep olive.", false, "#eee9dd", "#5e6b3a"), themeRow("Studio mono", "Black and white only.", false, "#0a0a0a", "#f5f5f2"), row("Follow the phone", "Dark at night, light by day", "")])}` }),
  About: () => page({ title: "About", sub: "Etí by Tesh Labs", back: "Home",
    body: `${group("Updates", [row("App version", "", "202612161514"), row("Installed app", "", "1.0.0"), row("Last checked", "", "2 minutes ago"), row("Status", "", "Up to date")])}${group("Listening", [toggle("Show numbers", "Level and detail on Live", false), toggle("Balance advice", "Tell me when a part is too loud or soft", true), row("Calibrate", "Make the numbers match a meter", "Done"), row("Appearance", "", "Graphite and bone")])}${group("Privacy", [toggle("Share usage counts", "Never audio. Only how often things happen.", false), row("Recordings", "Stay on this phone", "")])}` }),
  Notice: () => `<div class="screen"><div class="status"></div>${liveTop("off", "Not listening")}<main class="scroll withtabs live"><div class="verdict off"><small>NEEDS YOU</small><h1>Etí cannot hear.</h1><p>The microphone is blocked. Allow it to start listening.</p><div class="two">${btn("Allow microphone", "primary")}${btn("Not now", "ghost")}</div></div></main>${tabBar("live")}</div>`,
};

function stepper(n) { return `<span class="stepper${n ? " has" : ""}"><i>&minus;</i><em>${n}</em><i>+</i></span>`; }
function themeRow(name, text, on, base, acc) { return `<div class="row"><div class="swatch" style="background:${base};border-color:${acc}"><u style="background:${acc}"></u></div><div class="rt"><b>${name}</b><span>${text}</span></div>${on ? `<span class="tick">${svg(I.check, 20, 2.4)}</span>` : ""}</div>`; }
function SCREENS_RAW_HOME() {
  return `<div class="screen dim2"><div class="status"></div><main class="scroll withtabs"><div class="large"><h1>Main church</h1></div></main>${tabBar("live")}</div>`;
}

export const ORDER = [
  ["Home", "Home"], ["HomeSwitcher", "Home, setup switcher sheet"],
  ["LiveGood", "Live, sounding good"], ["LiveFix", "Live, a fix"], ["LiveFeedback", "Live, feedback"], ["LiveNumbers", "Live, show numbers"], ["Notice", "Live, microphone blocked"],
  ["Setup", "Setup, inputs"], ["SetupMixer", "Setup, mixer"], ["Soundcheck", "Soundcheck, listening"], ["SoundcheckResult", "Soundcheck, result"],
  ["Calibrate", "Calibrate"], ["Mixer", "Mixer"], ["Learn", "Learn catalogue"], ["LearnTopic", "Learn topic"], ["Teach", "Teach"], ["Mark", "Mark"], ["Labelling", "Labelling"], ["Recordings", "Recordings"],
  ["Reports", "Reports list"], ["ReportsScrolled", "Reports, title collapsed on scroll"], ["ReportsSwipe", "Reports, swipe actions"], ["ReportsEmpty", "Reports, empty"], ["ReportsLoading", "Reports, loading"], ["ReportsError", "Reports, error"], ["Report", "Report"],
  ["Appearance", "Appearance"], ["About", "About"],
];
