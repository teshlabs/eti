/**
 * The site's own Worker, in front of the static apps/web/dist assets. Cloudflare's git
 * integration still deploys the assets automatically on every push; this script only adds
 * two paths that the assets build never has, because they come from the separate Android
 * CI build: /install, a plain page explaining what Eti is and how to install it, and
 * /install/eti-debug.apk, the debug APK itself, uploaded straight to the INSTALLS R2
 * bucket by that CI job. wrangler.jsonc's assets.run_worker_first sends only those two
 * paths here; everything else still goes straight to the static assets, unchanged.
 */

// The few parts of the R2 binding used here, so the handler can be tested with a fake.
export interface R2ObjectBodyLike {
  size: number;
  body: ReadableStream;
}
export interface R2BucketLike {
  get(key: string): Promise<R2ObjectBodyLike | null>;
}

// The few parts of the assets binding used here, so the handler can be tested with a fake.
export interface FetcherLike {
  fetch(request: Request): Promise<Response>;
}

export interface Env {
  ASSETS: FetcherLike;
  INSTALLS: R2BucketLike;
}

export const APK_KEY = "eti-debug.apk";

const text = (body: string, status: number, contentType = "text/plain; charset=utf-8"): Response =>
  new Response(body, { status, headers: { "content-type": contentType, "cache-control": "no-store" } });

const INSTALL_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Install Eti</title>
<style>
  body { font: 16px/1.5 system-ui, sans-serif; max-width: 32rem; margin: 3rem auto; padding: 0 1.5rem; color: #1a1a1a; }
  h1 { font-size: 1.4rem; }
  a.button { display: inline-block; margin: 1rem 0; padding: 0.75rem 1.5rem; background: #1a1a1a; color: #fff; text-decoration: none; border-radius: 0.5rem; }
  ol { padding-left: 1.2rem; }
  li { margin: 0.5rem 0; }
</style>
</head>
<body>
<h1>Install Eti</h1>
<p>Eti listens to the room and tells you what to change on the mixer. This is a debug build,
rebuilt from the latest code after every change; you only need to install it once.</p>
<a class="button" href="/install/eti-debug.apk">Download Eti (APK)</a>
<ol>
<li>Tap the button above to download the file.</li>
<li>Open it. Android will ask to allow installing from this source once; allow it.</li>
<li>Open Eti. From now on, each time you open it, it checks for the latest version on its own
and updates itself in the background, with no second download.</li>
</ol>
<p>If Android ever tells you to reinstall, it is because a change needs this page again; that
should be rare.</p>
</body>
</html>
`;

export async function handle(request: Request, env: Env): Promise<Response> {
  if (request.method !== "GET") return text("Read only", 405);

  const url = new URL(request.url);

  if (url.pathname === "/install" || url.pathname === "/install/") {
    return new Response(INSTALL_PAGE, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  }

  if (url.pathname === `/install/${APK_KEY}`) {
    const object = await env.INSTALLS.get(APK_KEY);
    if (!object) return text("Not built yet. Try again after the next merge to main.", 404);
    return new Response(object.body, {
      headers: {
        "content-type": "application/vnd.android.package-archive",
        "content-disposition": `attachment; filename="${APK_KEY}"`,
        "content-length": String(object.size),
        "cache-control": "no-store",
      },
    });
  }

  return env.ASSETS.fetch(request);
}

export default {
  fetch: (request: Request, env: Env): Promise<Response> => handle(request, env),
};
