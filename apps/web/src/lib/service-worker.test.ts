import { describe, expect, it, vi } from "vitest";
import { setupServiceWorker } from "./service-worker";

function host(existing = 2) {
  const unregister = vi.fn(async () => true);
  return {
    unregister,
    register: vi.fn(async () => undefined),
    getRegistrations: vi.fn(async () => Array.from({ length: existing }, () => ({ unregister }))),
  };
}

describe("setupServiceWorker", () => {
  it("registers on the web in production", async () => {
    const h = host();
    await setupServiceWorker({ native: false, production: true, host: h });
    expect(h.register).toHaveBeenCalledWith("/sw.js");
    expect(h.unregister).not.toHaveBeenCalled();
  });

  it("never registers in the native shell and removes old workers", async () => {
    const h = host(2);
    await setupServiceWorker({ native: true, production: true, host: h });
    expect(h.register).not.toHaveBeenCalled();
    expect(h.unregister).toHaveBeenCalledTimes(2);
  });

  it("skips dev builds on the web", async () => {
    const h = host();
    await setupServiceWorker({ native: false, production: false, host: h });
    expect(h.register).not.toHaveBeenCalled();
  });

  it("does nothing without service worker support, and swallows failures", async () => {
    await expect(setupServiceWorker({ native: true, production: true, host: undefined })).resolves.toBeUndefined();
    const h = host();
    h.register.mockRejectedValueOnce(new Error("no"));
    await expect(setupServiceWorker({ native: false, production: true, host: h })).resolves.toBeUndefined();
  });
});
