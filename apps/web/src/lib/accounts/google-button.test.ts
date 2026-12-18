import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: Array<{ kind: string; arg: unknown }> = [];
let token: string | null = "native-id-token";
vi.mock("@capgo/capacitor-social-login", () => ({
  SocialLogin: {
    initialize: async (arg: unknown) => void calls.push({ kind: "initialize", arg }),
    login: async (arg: unknown) => {
      calls.push({ kind: "login", arg });
      return { provider: "google", result: { idToken: token } };
    },
  },
}));

const { nativeGoogle } = await import("./google-button");

const platform = (native: boolean, plugin: boolean) => ({ isNativePlatform: () => native, isPluginAvailable: (name: string) => plugin && name === "SocialLogin" });

describe("Google sign-in in the Android app", () => {
  beforeEach(() => {
    calls.length = 0;
    token = "native-id-token";
  });

  it("is not used on the web, nor on an older APK without the plugin", () => {
    expect(nativeGoogle(platform(false, true))).toBeNull();
    expect(nativeGoogle(platform(true, false))).toBeNull();
  });

  it("asks Android with the web client id and returns the ID token, initialising once", async () => {
    const native = nativeGoogle(platform(true, true));
    expect(await native?.signIn("web-123.apps.googleusercontent.com")).toBe("native-id-token");
    await native?.signIn("web-123.apps.googleusercontent.com");
    expect(calls.filter((c) => c.kind === "initialize")).toEqual([
      { kind: "initialize", arg: { google: { webClientId: "web-123.apps.googleusercontent.com", mode: "online", skipAuthOnlyAuthorizationAfterSignIn: true } } },
    ]);
    expect(calls.filter((c) => c.kind === "login")).toHaveLength(2);
  });

  it("fails rather than signing in with no token", async () => {
    token = null;
    await expect(nativeGoogle(platform(true, true))?.signIn("web-123")).rejects.toThrow("no-token");
  });
});
