/**
 * Loads Google Identity Services on demand and draws its button. Only called when a client id exists
 * and only on a screen that is online; offline it fails quietly and the screen says so.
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

export async function drawGoogleButton(parent: HTMLElement, clientId: string, onToken: (idToken: string) => void): Promise<void> {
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
