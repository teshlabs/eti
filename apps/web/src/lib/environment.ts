/**
 * What the phone itself reports that changes what Etí can do: whether the page is visible (a call or
 * a locked screen hides it), whether there is a network, the battery, how hot the processor is, and
 * whether the microphone is still allowed. Each is read from a browser API when one exists; when a
 * phone offers none, that fact stays unknown and nothing is claimed. The browser objects are passed
 * in, so the same code is tested with fakes.
 */

export interface EnvironmentState {
  visible: boolean;
  online: boolean;
  battery: { level: number; charging: boolean } | null;
  hot: boolean;
  micPermission: "granted" | "denied" | "unknown";
}

type Listener = () => void;

interface BatteryLike {
  level: number;
  charging: boolean;
  addEventListener(type: string, listener: Listener): void;
  removeEventListener(type: string, listener: Listener): void;
}
interface PermissionStatusLike {
  state: string;
  addEventListener(type: string, listener: Listener): void;
  removeEventListener(type: string, listener: Listener): void;
}
interface PressureObserverLike {
  observe(source: string): Promise<void> | void;
  disconnect(): void;
}
type PressureRecord = { state: string };

export interface EnvironmentSources {
  document: { visibilityState: string; addEventListener(type: string, l: Listener): void; removeEventListener(type: string, l: Listener): void };
  window: { addEventListener(type: string, l: Listener): void; removeEventListener(type: string, l: Listener): void };
  navigator: {
    onLine: boolean;
    getBattery?: () => Promise<BatteryLike>;
    permissions?: { query(d: { name: string }): Promise<PermissionStatusLike> };
  };
  PressureObserver?: new (callback: (records: PressureRecord[]) => void) => PressureObserverLike;
}

export function readEnvironment(sources: EnvironmentSources): EnvironmentState {
  return { visible: sources.document.visibilityState !== "hidden", online: sources.navigator.onLine, battery: null, hot: false, micPermission: "unknown" };
}

/** Starts watching. `onChange` gets the whole state each time any part changes. Returns a function that stops everything. */
export function watchEnvironment(sources: EnvironmentSources, onChange: (state: EnvironmentState) => void): () => void {
  const state = readEnvironment(sources);
  const emit = (): void => onChange({ ...state, battery: state.battery ? { ...state.battery } : null });
  const cleanups: Array<() => void> = [];
  let stopped = false;

  const onVisibility: Listener = () => {
    state.visible = sources.document.visibilityState !== "hidden";
    emit();
  };
  const onNet: Listener = () => {
    state.online = sources.navigator.onLine;
    emit();
  };
  sources.document.addEventListener("visibilitychange", onVisibility);
  sources.window.addEventListener("online", onNet);
  sources.window.addEventListener("offline", onNet);
  cleanups.push(() => sources.document.removeEventListener("visibilitychange", onVisibility));
  cleanups.push(() => sources.window.removeEventListener("online", onNet));
  cleanups.push(() => sources.window.removeEventListener("offline", onNet));

  if (sources.navigator.getBattery) {
    void sources.navigator
      .getBattery()
      .then((b) => {
        if (stopped) return;
        const read: Listener = () => {
          state.battery = { level: b.level, charging: b.charging };
          emit();
        };
        read();
        b.addEventListener("levelchange", read);
        b.addEventListener("chargingchange", read);
        cleanups.push(() => b.removeEventListener("levelchange", read));
        cleanups.push(() => b.removeEventListener("chargingchange", read));
      })
      .catch(() => undefined);
  }

  if (sources.PressureObserver) {
    try {
      const observer = new sources.PressureObserver((records) => {
        const last = records[records.length - 1];
        if (!last) return;
        state.hot = last.state === "serious" || last.state === "critical";
        emit();
      });
      void Promise.resolve(observer.observe("cpu")).catch(() => undefined);
      cleanups.push(() => observer.disconnect());
    } catch {
      // This phone does not report processor pressure; the hot state simply never shows.
    }
  }

  if (sources.navigator.permissions) {
    void sources.navigator.permissions
      .query({ name: "microphone" })
      .then((p) => {
        if (stopped) return;
        const read: Listener = () => {
          state.micPermission = p.state === "granted" ? "granted" : p.state === "denied" ? "denied" : "unknown";
          emit();
        };
        read();
        p.addEventListener("change", read);
        cleanups.push(() => p.removeEventListener("change", read));
      })
      .catch(() => undefined);
  }

  emit();
  return () => {
    stopped = true;
    cleanups.forEach((c) => c());
  };
}
