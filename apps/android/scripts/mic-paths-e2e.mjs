/* global process, fetch, setTimeout, WebSocket, console */
// Runs inside the emulator job of .github/workflows/android.yml, after the app is open and its
// WebView's devtools socket is forwarded to the given port. It drives the WebView over the
// Chrome DevTools Protocol and prints what each microphone path actually did, as JSON lines.
// Argument: port. Exits non-zero only when the page cannot be reached.

const port = process.argv[2] ?? "9222";

async function page() {
  for (let i = 0; i < 30; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const target = list.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
      if (target) return target.webSocketDebuggerUrl;
    } catch {
      // The socket is not up yet.
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error("no WebView page to drive");
}

const socket = new WebSocket(await page());
await new Promise((resolve, reject) => {
  socket.onopen = resolve;
  socket.onerror = reject;
});
let next = 1;
const pending = new Map();
socket.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  }
};
function evaluate(expression) {
  const id = next++;
  socket.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true, userGesture: true } }));
  return new Promise((resolve) => pending.set(id, (msg) => resolve(msg.result?.result?.value ?? msg.result?.exceptionDetails?.exception?.description ?? JSON.stringify(msg))));
}

// The web view's own microphone, as Calibrate and the room check used it before this fix.
const webMic = await evaluate(`navigator.mediaDevices.getUserMedia({ audio: true }).then(
  (s) => { s.getTracks().forEach((t) => t.stop()); return "granted"; },
  (e) => e.name)`);
console.log(JSON.stringify({ check: "web-view-microphone", result: webMic }));

// The native capture with a test sound playing from a separate audio graph, as they use it now.
const nativeWithSound = await evaluate(`(async () => {
  const P = Capacitor.Plugins.EtiCapture;
  let chunks = 0, during = 0, playing = false;
  const handle = await P.addListener("audio", () => { chunks += 1; if (playing) during += 1; });
  const started = await P.start();
  const ctx = new AudioContext();
  await ctx.resume();
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * 0.2;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(ctx.destination);
  playing = true;
  const t0 = performance.now();
  source.start();
  await new Promise((r) => { source.onended = r; });
  playing = false;
  const playedSeconds = (performance.now() - t0) / 1000;
  const state = ctx.state;
  await ctx.close();
  await P.stop();
  handle.remove();
  return JSON.stringify({ source: started.source, sampleRate: started.sampleRate, processing: started.processing, chunks, chunksWhilePlaying: during, playedSeconds: Math.round(playedSeconds * 10) / 10, graph: state });
})().catch((e) => "error: " + (e && e.message || e))`);
console.log(JSON.stringify({ check: "native-capture-with-playback", result: nativeWithSound }));

// The alert notice a phone that is put away gets: posted on the vibrate-only channel and on the
// chime channel, then the chime played on its own as Settings' "Try the alert" does. Builds from
// before alerts existed report "absent".
const alerts = await evaluate(`(async () => {
  if (!Capacitor.isPluginAvailable("EtiAlerts")) return "absent";
  const P = Capacitor.Plugins.EtiAlerts;
  const status = await P.status();
  const quiet = await P.notify({ title: "Feedback is ringing", body: "Emulator check, vibrate only.", sound: false });
  const sound = await P.notify({ title: "Feedback is ringing", body: "Emulator check, with the chime.", sound: true });
  const preview = await P.preview();
  return JSON.stringify({ enabled: status.enabled, quiet: quiet.posted, sound: sound.posted, preview: preview.played });
})().catch((e) => "error: " + (e && e.message || e))`);
console.log(JSON.stringify({ check: "alerts", result: alerts }));
socket.close();
