import { Capacitor } from "@capacitor/core";

/**
 * Loads Google Identity Services on demand and draws its button. Only called when a client id exists
 * and only on a screen that is online; offline it fails quietly and the screen says so.
 *
 * In the Android app the web button cannot work (Google refuses its sign-in pop-up inside a web view),
 * so the Gate shows its own button instead, which asks Android's Credential Manager through
 * @capgo/capacitor-social-login. Either way the screen receives a Google ID token whose audience is
 * the web client id, so AccountService.signInGoogle and the server check it the same way.
 */

interface GsiId {
  initialize(config: { client_id: string; callback: (r: { credential?: string }) => void; auto_select?: boolean }): void;
  renderButton(parent: HTMLElement, options: Record<string, unknown>): void;
}
declare global {
  interface Window {
    google?: { accounts: { id: GsiId } };
  }
}

const SRC = "https://accounts.google.com/gsi/client";
let loading: Promise<void> | null = null;

export function loadGoogle(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  // Do not even try offline: the browser would log a failed fetch, and the screen already explains.
  if (typeof navigator !== "undefined" && navigator.onLine === false) return Promise.reject(new Error("offline"));
  if (loading) return loading;
  loading = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error("offline"));
    };
    document.head.append(script);
  });
  return loading;
}

// Google wants initialize() once per page; the callback it keeps points at whichever screen drew the button last.
let handler: (idToken: string) => void = () => undefined;
let initialisedFor: string | null = null;

/** The native sign-in, or null on the web and on an older APK that does not have the plugin. */
export interface NativeGoogle {
  signIn(clientId: string): Promise<string>;
}

export function nativeGoogle(platform: { isNativePlatform(): boolean; isPluginAvailable(name: string): boolean } = Capacitor): NativeGoogle | null {
  if (!platform.isNativePlatform() || !platform.isPluginAvailable("SocialLogin")) return null;
  let initialised: string | null = null;
  return {
    async signIn(clientId) {
      // Loaded only here, so the plugin's code never weighs on the web app's first paint.
      const { SocialLogin } = await import("@capgo/capacitor-social-login");
      if (initialised !== clientId) {
        // Etí needs only who the person is, not access to their Google data, so the extra
        // authorisation step (which can hang on a plain BridgeActivity) is skipped.
        await SocialLogin.initialize({ google: { webClientId: clientId, mode: "online", skipAuthOnlyAuthorizationAfterSignIn: true } });
        initialised = clientId;
      }
      const response = await SocialLogin.login({ provider: "google", options: {} });
      const result = response.result as { idToken?: string | null } | undefined;
      if (!result?.idToken) throw new Error("no-token");
      return result.idToken;
    },
  };
}

export async function drawGoogleButton(parent: HTMLElement, clientId: string, onToken: (idToken: string) => void): Promise<void> {
  // In the Android app the Gate shows its own button through nativeGoogle(). An older APK without the plugin: the web button would open a pop-up Google refuses in a web view.
  if (Capacitor.isNativePlatform()) throw new Error("needs-new-app");
  await loadGoogle();
  const gsi = window.google?.accounts?.id;
  if (!gsi) throw new Error("unavailable");
  handler = onToken;
  if (initialisedFor !== clientId) {
    gsi.initialize({ client_id: clientId, callback: (r) => r.credential && handler(r.credential) });
    initialisedFor = clientId;
  }
  parent.replaceChildren();
  gsi.renderButton(parent, { type: "standard", theme: "outline", size: "large", text: "continue_with", shape: "pill", width: Math.min(320, parent.clientWidth || 320) });
}
