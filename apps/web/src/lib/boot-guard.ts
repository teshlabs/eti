/**
 * The native plugin's own appReadyTimeout already reverts to the last working bundle on its
 * own if notifyAppReady() is never called within it (default 10s) - that is the real safety
 * net, and it is the plugin's own well-tested mechanism, not something re-implemented here.
 * This adds one more layer in front of it: if mounting the app throws outright, roll back at
 * once instead of waiting out that timeout, so a bundle that cannot even start handing
 * control back is never left running.
 *
 * notifyAppReady() must be called as early as possible, before any network request or other
 * async work, so a bundle that starts but never truly works still gets the native timeout as
 * a backstop; this function is meant to wrap the mount call directly in main.ts, nothing else.
 */

export interface BootUpdater {
  notifyAppReady(): Promise<unknown>;
  reset(options: { toLastSuccessful: true }): Promise<void>;
}

export async function bootWithRollback(mountApp: () => void, updater: BootUpdater): Promise<void> {
  try {
    mountApp();
  } catch {
    // The reset call reloads the app from the last bundle that worked; in the real native
    // runtime it destroys this JavaScript context, so there is nothing meaningful left to do
    // after it (see CapacitorUpdaterPlugin.reset's own documented behaviour).
    await updater.reset({ toLastSuccessful: true });
    return;
  }
  await updater.notifyAppReady();
}
