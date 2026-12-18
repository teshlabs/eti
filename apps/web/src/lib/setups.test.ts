import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { DB_NAME } from "./db";
import { openDb } from "./db";
import { legacyInputs, legacyToSetup } from "./legacy-setup";
import { deleteSetupRow, listSetups, loadSetups, saveSetupRow, setCurrentSetupId } from "./setup-store";
import { duplicateSetup, newSetup, renameSetup, sanitiseBalance, sanitiseSetupRow, setupLine, uniqueName } from "./setups";
import { countOf, drumsNeedSplit, inputTotals, withAdded, withConnection, withCount, withExtra, withTypicalBand, defaultInputs } from "./setup";
import { channelsFromInputs } from "./mixer-setup";

/** The database exactly as version 4 of the app left it, then opened by this version. */
async function openOldShape(factory: IDBFactory, rows: Record<string, unknown>, services: Array<Record<string, unknown>>): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const request = factory.open(DB_NAME, 4);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore("sessions", { keyPath: "id" });
      db.createObjectStore("chunks", { keyPath: ["sessionId", "index"] });
      const settings = db.createObjectStore("settings", { keyPath: "key" });
      db.createObjectStore("labels", { keyPath: ["sessionId", "segment"] });
      const svc = db.createObjectStore("services", { keyPath: "id" });
      for (const [key, value] of Object.entries(rows)) settings.put({ key, value });
      for (const s of services) svc.put(s);
    };
    request.onsuccess = () => {
      request.result.close();
      resolve();
    };
    request.onerror = () => reject(request.error);
  });
}

const OLD_SETUP = { churchName: "Grace Chapel", counts: { pastor: 1, lead: 1, backing: 4, choir: 0, kit: 1, talking: 1, perc: 0, keys: 1, organ: 0, piano: 1, bass: 1, guitar: 1, violin: 0, horns: 1, tops: 2, subs: 1, monitors: 2 }, extras: [{ id: "extra-1-flute", name: "Flute", count: 1 }], updatedAt: 111 };
const OLD_MIXER = { brand: "Behringer", model: "XR18", genericKind: "analog", profileId: "behringer-xr18", gear: { geq: true, subAux: true, comp: false }, channels: [{ n: 1, role: "pastor", name: "Pastor mic" }, { n: 2, role: "lead", name: "Lead vocal" }, { n: 3, role: "piano", name: "Piano" }, { n: 4, role: "kit", name: "Drum kit" }], updatedAt: 5 };
const OLD_CAL = { offsetDb: 101.5, referenceDb: 80, measuredDbfs: -21.5, reference: "Decibel X", createdAt: 9 };

describe("the old single setup becomes a saved setup", () => {
  it("opens the old database shape in the new one, named after the old church", async () => {
    const factory = new IDBFactory();
    await openOldShape(factory, { setup: OLD_SETUP, mixer: OLD_MIXER, room: { measuredAt: 3, skipped: true, summary: null }, calibration: OLD_CAL }, [{ id: 1000, startedAt: 1000, report: { headline: "x" }, snapshot: { version: 1 } }]);
    const db = await openDb(factory);
    const { setups, current } = await loadSetups(db);
    expect(setups).toHaveLength(1);
    expect(current.name).toBe("Grace Chapel");
    expect(current.configured).toBe(true);
    expect(current.venue).toBe("church");
    expect(current.calibration?.offsetDb).toBe(101.5);
    expect(current.room?.skipped).toBe(true);
    expect(current.mixer.model).toBe("XR18");
    expect(current.mixer.gear.geq).toBe(true);
    // The old channel map keeps its numbers; the roles are the new ones.
    expect(current.mixer.channels.map((c) => [c.n, c.role])).toEqual([[1, "main-voice"], [2, "main-voice"], [3, "keys"], [4, "kit"]]);
    // Services are filed under it.
    const row = await new Promise<{ setupId: string }>((resolve) => {
      const r = db.transaction("services").objectStore("services").get(1000);
      r.onsuccess = () => resolve(r.result);
    });
    expect(row.setupId).toBe(current.id);
    // The old rows are still there.
    const kept = await new Promise<unknown>((resolve) => {
      const r = db.transaction("settings").objectStore("settings").get("setup");
      r.onsuccess = () => resolve(r.result);
    });
    expect(kept).toBeTruthy();
    db.close();
  });

  it("maps old roles by name, and does not guess the drums", () => {
    const inputs = legacyInputs(OLD_SETUP, 1);
    expect(inputs.counts["main-voice"]).toBe(1);
    expect(inputs.counts["backing-voices"]).toBe(4);
    expect(inputs.counts["keys"]).toBe(2);
    expect(inputs.counts["bass-guitar"]).toBe(1);
    expect(inputs.counts["electric-guitar"]).toBe(1);
    expect(inputs.counts["saxophone"]).toBe(1);
    expect(inputs.counts["talking-drum"]).toBe(1);
    expect(inputs.counts["main-speakers"]).toBe(2);
    expect(inputs.counts["subwoofers"]).toBe(1);
    expect(inputs.counts["stage-monitors"]).toBe(2);
    expect(inputs.counts["drums-unsplit"]).toBe(1);
    expect(inputs.counts["kick"]).toBeUndefined();
    expect(drumsNeedSplit(inputs)).toBe(true);
    expect(inputs.extras).toHaveLength(1);
  });

  it("a fresh phone with nothing saved gets one empty setup, and keeps it", async () => {
    const factory = new IDBFactory();
    const db = await openDb(factory);
    const first = await loadSetups(db);
    expect(first.setups).toHaveLength(1);
    expect(first.current.inputs.counts).toEqual({ "main-voice": 1 });
    const again = await loadSetups(db);
    expect(again.current.id).toBe(first.current.id);
    db.close();
  });

  it("tolerates damaged old rows", () => {
    const setup = legacyToSetup({ setup: "nonsense", mixer: 7 }, 5);
    expect(setup.name).toBe("My church");
    expect(setup.inputs.counts["main-voice"]).toBe(1);
  });
});

describe("keeping several setups", () => {
  it("saves, lists, renames and deletes with its own services", async () => {
    const db = await openDb(new IDBFactory());
    const a = newSetup("Main church", 100);
    const b = newSetup("Youth hall", 200, { venue: "hall" });
    await saveSetupRow(db, a);
    await saveSetupRow(db, b);
    await setCurrentSetupId(db, b.id);
    const tx = db.transaction("services", "readwrite");
    tx.objectStore("services").put({ id: 1, startedAt: 1, setupId: a.id });
    tx.objectStore("services").put({ id: 2, startedAt: 2, setupId: b.id });
    await new Promise((r) => (tx.oncomplete = () => r(null)));
    const loaded = await loadSetups(db);
    expect(loaded.setups.map((s) => s.name)).toEqual(["Main church", "Youth hall"]);
    expect(loaded.current.name).toBe("Youth hall");
    await deleteSetupRow(db, b.id);
    expect((await listSetups(db)).map((s) => s.name)).toEqual(["Main church"]);
    const left = await new Promise<unknown[]>((resolve) => {
      const r = db.transaction("services").objectStore("services").getAll();
      r.onsuccess = () => resolve(r.result);
    });
    expect(left).toHaveLength(1);
    // The current id pointed at a deleted setup, so it falls back.
    expect((await loadSetups(db)).current.name).toBe("Main church");
    db.close();
  });

  it("copies everything but the id, the dates and the name", () => {
    const a = { ...newSetup("Youth hall", 100, { venue: "hall", mainWord: "House" }), inputs: withAdded(defaultInputs(), "kick") };
    const copy = duplicateSetup(a, [a], 500);
    expect(copy.id).not.toBe(a.id);
    expect(copy.name).toBe("Youth hall copy");
    expect(copy.venue).toBe("hall");
    expect(copy.mainWord).toBe("House");
    expect(countOf(copy.inputs, "kick")).toBe(1);
    expect(copy.createdAt).toBe(500);
    expect(duplicateSetup(a, [a, copy], 600).name).toBe("Youth hall copy 2");
    // Changing the copy must not change the original.
    copy.inputs.counts["kick"] = 5;
    expect(countOf(a.inputs, "kick")).toBe(1);
  });

  it("holds nothing outside itself, so it can be synced as one piece", () => {
    const s = newSetup("Branch", 1);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
    expect(Object.keys(s).sort()).toEqual(["balance", "calibration", "configured", "createdAt", "id", "inputs", "mainWord", "mixer", "name", "room", "updatedAt", "venue"]);
  });

  it("renames, keeping the old name when the new one is blank", () => {
    const s = newSetup("Branch", 1);
    expect(renameSetup(s, "  Lagos   branch ", 5).name).toBe("Lagos branch");
    expect(renameSetup(s, "   ", 5).name).toBe("Branch");
    expect(uniqueName("Branch", [s])).toBe("Branch 2");
  });

  it("repairs a damaged setup row", () => {
    expect(sanitiseSetupRow(null)).toBeNull();
    expect(sanitiseSetupRow({})).toBeNull();
    const s = sanitiseSetupRow({ id: "x", name: "A", venue: "castle", mainWord: "Big", inputs: "junk" })!;
    expect(s.venue).toBe("church");
    expect(s.mainWord).toBe("Main");
    expect(s.inputs.counts).toEqual({ "main-voice": 1 });
  });
});

describe("the input catalogue", () => {
  it("starts with only the main voice, which has no count", () => {
    const i = defaultInputs();
    expect(inputTotals(i)).toEqual({ inputs: 1, speakers: 0 });
    expect(withCount(i, "main-voice", 3).counts["main-voice"]).toBe(1);
    expect(withAdded(i, "main-voice").counts["main-voice"]).toBe(1);
  });

  it("adds only what the church has, and counts speakers apart", () => {
    let i = withAdded(defaultInputs(), "keys");
    i = withCount(i, "backing-voices", 2);
    i = withAdded(i, "main-speakers");
    i = withCount(i, "subwoofers", 1);
    expect(inputTotals(i)).toEqual({ inputs: 4, speakers: 2 });
    i = withCount(i, "keys", 0);
    expect(i.counts["keys"]).toBeUndefined();
  });

  it("fills the typical church band", () => {
    const i = withTypicalBand(defaultInputs());
    expect(inputTotals(i).inputs).toBe(10);
    expect(i.counts).toMatchObject({ "main-voice": 1, "backing-voices": 2, keys: 1, "bass-guitar": 1, kick: 1, snare: 1, overheads: 2, "talking-drum": 1 });
  });

  it("asks plugged in or miked only where it matters, and forgets it when the item goes", () => {
    let i = withAdded(defaultInputs(), "electric-guitar");
    i = withConnection(i, "electric-guitar", "miked");
    expect(i.connections["electric-guitar"]).toBe("miked");
    expect(withConnection(i, "snare", "di")).toBe(i);
    i = withCount(i, "electric-guitar", 0);
    expect(i.connections["electric-guitar"]).toBeUndefined();
  });

  it("carries the connection into the channel map and never calls anything a mic", () => {
    let i = withTypicalBand(defaultInputs());
    i = withConnection(i, "bass-guitar", "di");
    const channels = channelsFromInputs(i);
    expect(channels.find((c) => c.role === "bass")?.connection).toBe("di");
    expect(channels.map((c) => c.name).join(" ")).not.toMatch(/\bmic\b/i);
    expect(channels.map((c) => c.role).slice(0, 3)).toEqual(["main-voice", "backing", "backing"]);
    expect(channels.find((c) => c.role === "backing")?.name).toBe("Backing voice 1");
  });

  it("adds extras as inputs", () => {
    const i = withExtra(defaultInputs(), " Harp ");
    expect(inputTotals(i).inputs).toBe(2);
    expect(channelsFromInputs(i).at(-1)).toMatchObject({ role: "other", name: "Harp" });
  });

  it("describes a setup in a line using the church's word for the main speakers", () => {
    let s = newSetup("Main church", 1, { mainWord: "House" });
    s = { ...s, inputs: withCount(withCount(defaultInputs(), "main-speakers", 2), "subwoofers", 1) };
    expect(setupLine(s)).toContain("2 House speakers, 1 sub");
  });
});

describe("the band's learned sound", () => {
  const TAUGHT = { version: 1 as const, noisePower: [1e-6, 1e-6, 1e-6], inputs: [{ group: "keys" as const, template: [0.2, 0.5, 0.3], learnedAt: 4, refinedBy: 2 }] };

  it("adds an empty balance to a setup saved before it existed (migration 6)", async () => {
    const factory = new IDBFactory();
    // The database exactly as version 5 left it: a setup row with no balance field.
    await new Promise<void>((resolve, reject) => {
      const request = factory.open(DB_NAME, 5);
      request.onupgradeneeded = () => {
        const db = request.result;
        db.createObjectStore("sessions", { keyPath: "id" });
        db.createObjectStore("chunks", { keyPath: ["sessionId", "index"] });
        db.createObjectStore("settings", { keyPath: "key" });
        db.createObjectStore("labels", { keyPath: ["sessionId", "segment"] });
        db.createObjectStore("services", { keyPath: "id" });
        const store = db.createObjectStore("setups", { keyPath: "id" });
        const old: Record<string, unknown> = { ...newSetup("Old", 7) };
        delete old.balance;
        store.put(old);
      };
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
    const db = await openDb(factory);
    const rows = await listSetups(db);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.balance).toBeNull();
    db.close();
  });

  it("gives a setup saved before monitor feeds existed one feed per stage monitor, on the desk's first sends (migration 7)", async () => {
    const factory = new IDBFactory();
    // The database as version 6 left it: a setup that counts two stage monitors, and a mixer record with no feeds.
    await new Promise<void>((resolve, reject) => {
      const request = factory.open(DB_NAME, 6);
      request.onupgradeneeded = () => {
        const db = request.result;
        db.createObjectStore("sessions", { keyPath: "id" });
        db.createObjectStore("chunks", { keyPath: ["sessionId", "index"] });
        db.createObjectStore("settings", { keyPath: "key" });
        db.createObjectStore("labels", { keyPath: ["sessionId", "segment"] });
        db.createObjectStore("services", { keyPath: "id" });
        const store = db.createObjectStore("setups", { keyPath: "id" });
        const base = newSetup("Old", 7);
        const old: Record<string, unknown> = {
          ...base,
          inputs: { ...base.inputs, counts: { ...base.inputs.counts, "stage-monitors": 2 } },
          mixer: { ...base.mixer, monitorFeeds: undefined, subFeed: undefined },
        };
        delete (old.mixer as Record<string, unknown>).monitorFeeds;
        delete (old.mixer as Record<string, unknown>).subFeed;
        store.put(old);
        const none = { ...newSetup("No monitors", 8) };
        store.put(none);
      };
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
    const db = await openDb(factory);
    const rows = await listSetups(db);
    const old = rows.find((r) => r.name === "Old")!;
    expect(old.mixer.monitorFeeds).toEqual([{ monitor: "Monitor 1", send: "bus1" }, { monitor: "Monitor 2", send: "bus2" }]);
    expect(old.mixer.subFeed).toBeUndefined();
    expect(rows.find((r) => r.name === "No monitors")!.mixer.monitorFeeds).toEqual([]);
    // Opening again changes nothing.
    db.close();
    const again = await openDb(factory);
    expect((await listSetups(again)).find((r) => r.name === "Old")!.mixer.monitorFeeds).toHaveLength(2);
    again.close();
  });

  it("keeps a feed the volunteer chose, drops one the desk does not have, and follows the monitor count", () => {
    const setup = newSetup("Feeds", 1);
    const inputs = { ...setup.inputs, counts: { ...setup.inputs.counts, "stage-monitors": 2 } };
    const row = sanitiseSetupRow({ ...setup, inputs, mixer: { ...setup.mixer, monitorFeeds: [{ monitor: "Monitor 1", send: "bus4" }, { monitor: "Monitor 2", send: "nonsense" }], subFeed: { kind: "bus", send: "bus6" } } })!;
    expect(row.mixer.monitorFeeds).toEqual([{ monitor: "Monitor 1", send: "bus4" }, { monitor: "Monitor 2", send: "bus2" }]);
    expect(row.mixer.subFeed).toEqual({ kind: "bus", send: "bus6" });
    const noSub = sanitiseSetupRow({ ...setup, inputs, mixer: { ...setup.mixer, subFeed: { kind: "bus", send: "fx1" } } })!;
    expect(noSub.mixer.subFeed).toBeUndefined();
    const oneKnob = sanitiseSetupRow({ ...setup, inputs, mixer: { ...setup.mixer, subFeed: { kind: "own-knob" } } })!;
    expect(oneKnob.mixer.subFeed).toEqual({ kind: "own-knob" });
  });

  it("keeps good templates and drops broken ones", () => {
    expect(sanitiseBalance(TAUGHT)).toEqual(TAUGHT);
    expect(sanitiseBalance({ ...TAUGHT, inputs: [{ ...TAUGHT.inputs[0], template: [1, 2] }] })).toBeNull();
    expect(sanitiseBalance({ ...TAUGHT, noisePower: [NaN] })).toBeNull();
    expect(sanitiseBalance("nope")).toBeNull();
  });

  it("keeps the frame-fit shapes when they are sound, and keeps the templates when only the shapes are broken", () => {
    // A row saved before shapes existed loads exactly as it was: TAUGHT above has none.
    const withShapes = { ...TAUGHT, backgroundShapes: [[0.3, 0.3, 0.4]], inputs: [{ ...TAUGHT.inputs[0], shapes: [[0.1, 0.8, 0.1], [0.5, 0.25, 0.25]] }] };
    expect(sanitiseBalance(withShapes)).toEqual(withShapes);
    const broken = sanitiseBalance({ ...TAUGHT, backgroundShapes: [[NaN, 1, 1]], inputs: [{ ...TAUGHT.inputs[0], shapes: [[1, 2]] }] });
    expect(broken).toEqual(TAUGHT);
    expect(broken?.backgroundShapes).toBeUndefined();
    expect(broken?.inputs[0]).not.toHaveProperty("shapes");
  });

  it("a copy of a setup is taught again, because the room is different", () => {
    const source = { ...newSetup("A", 1), balance: TAUGHT };
    expect(duplicateSetup(source, [source], 2).balance).toBeNull();
    expect(sanitiseSetupRow({ ...source }, 3)?.balance).toEqual(TAUGHT);
  });
});
