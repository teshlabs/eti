/**
 * Toasts: a short line that says what just happened and goes by itself. One at a time; a new one
 * replaces the old. `error` ones stay longer and say what to do. The host (Toast.svelte) is mounted
 * once by the shell, so a screen only calls toast().
 */
export interface ToastItem {
  id: number;
  text: string;
  tone: "info" | "good" | "error";
}

let current = $state<ToastItem | null>(null);
let n = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

export const toastState = {
  get current(): ToastItem | null {
    return current;
  },
};

export function toast(text: string, tone: ToastItem["tone"] = "info"): void {
  clearTimeout(timer);
  current = { id: ++n, text, tone };
  timer = setTimeout(dismissToast, tone === "error" ? 6000 : 3200);
}

export function dismissToast(): void {
  clearTimeout(timer);
  current = null;
}
