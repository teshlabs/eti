# Google sign-in: what Daniel does

Etí's web sign-in uses Google Identity Services. It needs one thing from you: a free OAuth client
ID. No card is needed. You can do all of this on your phone in a browser.

1. Open console.cloud.google.com and sign in with the Google account that should own it.
2. Create a project called "Eti" (top bar, project picker, New project).
3. Open "APIs and Services", then "OAuth consent screen" (called "Google Auth Platform" in newer
   accounts). Choose External, app name "Etí", your email as support and developer contact.
   Add no sensitive scopes: Etí only needs the default email and profile. Leave it in Testing
   while you try it (add your own address as a test user), then press Publish app when ready.
4. Open "Credentials", Create credentials, "OAuth client ID", type "Web application", name "Etí web".
5. Under "Authorised JavaScript origins" add each origin exactly, with no path and no trailing slash:
   - the production address (for example `https://eti.example.com`, whatever the Cloudflare
     Worker serves it on)
   - one entry for each Cloudflare preview address you want to sign in on. Google does not accept
     wildcards, so previews must be added one at a time, or tested on production after merge.
   - `http://localhost:5173` if you ever run it on a computer.
   No redirect URIs are needed: the button returns a token to the page, it does not redirect.
6. Copy the client ID (it ends in `.apps.googleusercontent.com`). It is not a secret.
7. Give it to the build as `VITE_GOOGLE_CLIENT_ID`: in Cloudflare, Workers and Pages, the Etí
   project, Settings, Variables and Secrets, add a build variable with that name. Rebuild.

Until the ID exists the Google button is replaced by a calm note ("Google sign-in is being set up"),
and email and guest keep working. Without the accounts server, Etí checks the ID token's audience,
issuer and expiry on the phone only. With the server (accounts-server.md, step 3), the server also
checks Google's signature against Google's published keys before it signs anyone in.

The Android app signs in through Android's own Google sheet and needs a second client ID, of type
Android, in the same Google Cloud project: package `com.teshlabs.eti` and the SHA-1 of the fixed debug key
(`keytool -list -v -keystore eti-debug.jks -alias etidebug`, see android-signing.md). That ID is not typed
anywhere in Etí: Google only checks that it exists. The app still passes the web client ID, so the token's
audience is the web client ID on both web and Android.
