/**
 * The offline worker belongs to the browser build only. Inside the native shell the updater swaps
 * bundles on disk, and a worker that serves "/" from its own cache would keep showing the old
 * index.html after a swap, so updates would seem not to apply. There it is never registered, and
 * one left over from an earlier build is removed.
 */
export interface WorkerHost {
  register(url: string): Promise<unknown>;
  getRegistrations(): Promise<ReadonlyArray<{ unregister(): Promise<boolean> }>>;
}

export async function setupServiceWorker(options: {
  native: boolean;
  production: boolean;
  host: WorkerHost | undefined;
}): Promise<void> {
  const { native, production, host } = options;
  if (!host) return;
  try {
    if (native) {
      const found = await host.getRegistrations();
      await Promise.all(found.map((r) => r.unregister()));
      return;
    }
    // Dev builds skip the worker so hot reload is never served from cache.
    if (production) await host.register("/sw.js");
  } catch {
    // Offline support is a bonus; the app works without it.
  }
}
