// @vitest-environment happy-dom
import { flushSync, mount, unmount, tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import Gate from "./Gate.svelte";
import { createAccountService } from "./lib/accounts/service";
import { createMemoryStore } from "./lib/accounts/memory-store";
import { hashPassword } from "./lib/accounts/password";
import type { Remote } from "./lib/accounts/remote";

let mounted: ReturnType<typeof mount> | null = null;
afterEach(() => {
  if (mounted) void unmount(mounted);
  mounted = null;
  document.body.innerHTML = "";
  history.replaceState(null, "", "/");
});

const fastHash = (p: string) => hashPassword(p, 1000);

/** Only the reset calls matter here; the rest are never reached. */
function remote(): Remote & { asked: string[] } {
  const asked: string[] = [];
  const never = () => Promise.reject(new Error("not used"));
  return {
    asked,
    signUp: never,
    signIn: never,
    google: never,
    signOut: async () => undefined,
    deleteAccount: async () => undefined,
    requestReset: async (email) => void asked.push(email),
    confirmReset: async (token) => {
      asked.push(token);
      return { token: "session-token-xxxxxxxxxxxxxxxx", account: { id: "acct-1", name: "Ada", email: "ada@example.com", method: "email" } };
    },
    pull: async () => ({ rev: 0, records: [] }),
    push: async () => ({ rev: 0, applied: [], conflicts: [] }),
  };
}

const button = (name: string): HTMLButtonElement => [...document.body.querySelectorAll("button")].find((b) => b.textContent?.trim() === name)!;
const settle = async () => {
  for (let i = 0; i < 10; i++) await tick();
  await new Promise((r) => setTimeout(r, 20));
  flushSync();
};

describe("Gate: forgot password", () => {
  it("keeps the old explanation when this build has no accounts server", () => {
    const svc = createAccountService({ store: createMemoryStore(), hash: fastHash, googleClientId: null });
    mounted = mount(Gate, { target: document.body, props: { svc, hasVenue: false, onDone: () => {} } });
    flushSync();
    button("Sign in with email").click();
    flushSync();
    button("Forgot your password?").click();
    flushSync();
    expect(document.body.textContent).toContain("cannot be recovered from this phone");
  });

  it("emails a link when there is a server, and says the same thing whether or not the account exists", async () => {
    const server = remote();
    const svc = createAccountService({ store: createMemoryStore(), hash: fastHash, googleClientId: null, remote: server });
    mounted = mount(Gate, { target: document.body, props: { svc, hasVenue: false, onDone: () => {} } });
    flushSync();
    button("Sign in with email").click();
    flushSync();
    button("Forgot your password?").click();
    flushSync();
    const input = document.body.querySelector<HTMLInputElement>("input[type=email]")!;
    input.value = "ada@example.com";
    input.dispatchEvent(new Event("input"));
    flushSync();
    button("Email me a link").click();
    await settle();
    expect(server.asked).toEqual(["ada@example.com"]);
    expect(document.body.textContent).toContain("If there is an Etí account for ada@example.com");
  });

  it("opens on the new-password screen from the emailed link, and signs in", async () => {
    history.replaceState(null, "", "/#reset=abcdefghijklmnopqrstuvwx");
    const server = remote();
    const svc = createAccountService({ store: createMemoryStore(), hash: fastHash, googleClientId: null, remote: server });
    const onDone = vi.fn();
    mounted = mount(Gate, { target: document.body, props: { svc, hasVenue: false, onDone } });
    flushSync();
    expect(document.body.textContent).toContain("Set a new password");
    const input = document.body.querySelector<HTMLInputElement>("input[type=password]")!;
    input.value = "battery staple";
    input.dispatchEvent(new Event("input"));
    flushSync();
    button("Save and sign in").click();
    await settle();
    expect(server.asked).toEqual(["abcdefghijklmnopqrstuvwx"]);
    expect((await svc.currentAccount())?.email).toBe("ada@example.com");
    expect(location.hash).toBe("");
    // A new account with nothing in it goes on to naming its first venue.
    expect(document.body.textContent).toContain("Name your venue");
  });
});

describe("Gate: welcome", () => {
  it("offers the Dark and Light switch on the first screen, before any account", () => {
    const svc = createAccountService({ store: createMemoryStore(), hash: fastHash, googleClientId: null });
    mounted = mount(Gate, { target: document.body, props: { svc, hasVenue: false, onDone: () => {} } });
    flushSync();
    expect(document.querySelector('.brandrow [aria-label^="Switch to"]')).not.toBeNull();
  });
});

describe("Gate: venue name", () => {
  it("lets the suggested name be cleared and replaced, without putting it back", async () => {
    history.replaceState(null, "", "/#reset=abcdefghijklmnopqrstuvwx");
    const svc = createAccountService({ store: createMemoryStore(), hash: fastHash, googleClientId: null, remote: remote() });
    mounted = mount(Gate, { target: document.body, props: { svc, hasVenue: false, onDone: () => {} } });
    flushSync();
    const pw = document.body.querySelector<HTMLInputElement>("input[type=password]")!;
    pw.value = "battery staple";
    pw.dispatchEvent(new Event("input"));
    flushSync();
    button("Save and sign in").click();
    await settle();
    expect(document.body.textContent).toContain("Name your venue");
    const field = document.body.querySelector<HTMLInputElement>("input:not([type=password])")!;
    expect(field.value).toBe("My church");
    // Backspace one letter at a time, as a phone keyboard does, down to nothing.
    for (let n = field.value.length - 1; n >= 0; n--) {
      field.value = field.value.slice(0, n);
      field.dispatchEvent(new Event("input"));
      flushSync();
      expect(field.value).toBe("My church".slice(0, n));
    }
    field.value = "Grace Chapel";
    field.dispatchEvent(new Event("input"));
    flushSync();
    expect(field.value).toBe("Grace Chapel");
  });
});

