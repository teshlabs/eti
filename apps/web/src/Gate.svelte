<script lang="ts">
  import { Button, IconButton, Segmented, TextField } from "./ui";
  import ThemeToggle from "./ThemeToggle.svelte";
  import { drawGoogleButton, nativeGoogle } from "./lib/accounts/google-button";
  import { googleClientId } from "./lib/accounts/google";
  import { MIN_PASSWORD_LENGTH, EMAIL_PATTERN, cleanEmail, passwordStrength } from "./lib/accounts/password";
  import type { AccountService } from "./lib/accounts/service";
  import { resetTokenFrom } from "./lib/accounts/remote";
  import { untrack } from "svelte";
  import { AuthError } from "./lib/accounts/types";
  import { VENUES, VENUE_LABEL, type VenueType } from "./lib/venue";

  /**
   * Everything before Home: the welcome, signing in, making an account, forgot password, and naming
   * the first venue. A volunteer is never blocked: "Continue without an account" is on the first screen
   * and works offline.
   */
  let { svc, hasVenue, onDone }: { svc: AccountService; hasVenue: boolean; onDone: (createdVenue: boolean) => void } = $props();

  // A still row of meter bars, one of them amber: the room being heard, and the one thing in it to act on.
  const BARS = [0.3, 0.5, 0.8, 0.55, 1, 0.7, 0.4, 0.65, 0.9, 0.5, 0.35, 0.6, 0.45, 0.25];
  // How far each bar dips while the welcome waits. Uneven on purpose, so the row breathes like a
  // room on a meter rather than a loading spinner.
  const LOW = [0.55, 0.7, 0.45, 0.8, 0.62, 0.5, 0.75];

  type Step = "welcome" | "signin" | "create" | "forgot" | "sent" | "reset" | "bring" | "venue";
  // A reset link from the email opens straight on the new-password screen.
  // Read once, on opening: the service does not change while the Gate is open.
  const resetToken = untrack(() => svc.serverReady()) ? resetTokenFrom(location.hash) : null;
  let step = $state<Step>(resetToken ? "reset" : "welcome");
  let busy = $state(false);
  let error = $state("");
  let name = $state("");
  let email = $state("");
  let password = $state("");
  let showPassword = $state(false);
  let touched = $state<Record<string, boolean>>({});
  let venueName = $state("");
  let venueKind = $state<VenueType>("church");
  let guestVenues = $state(0);
  let googleNote = $state("");
  let googleHost = $state<HTMLElement | null>(null);

  const clientId = googleClientId();
  // The Android app signs in through Android itself; null on the web and on an APK without the plugin.
  const native = clientId ? nativeGoogle() : null;
  const nativeSignIn = (): void =>
    void run(async () => {
      let token: string;
      try {
        token = await (native as NonNullable<typeof native>).signIn(clientId as string);
      } catch {
        // Closing Google's sheet lands here too, so the words stay calm.
        googleNote = "Google sign-in did not finish. Try again, or use email.";
        return;
      }
      googleNote = "";
      await svc.signInGoogle(token);
      await afterSignIn();
    });
  const strength = $derived(passwordStrength(password));
  const emailProblem = $derived(touched["email"] && !EMAIL_PATTERN.test(cleanEmail(email)) ? "That email address does not look right." : "");
  const passwordProblem = $derived(touched["password"] && password.length < MIN_PASSWORD_LENGTH ? `Use at least ${MIN_PASSWORD_LENGTH} characters.` : "");
  const nameProblem = $derived(touched["name"] && name.trim() === "" ? "Tell us what to call you." : "");

  function show(next: Step): void {
    step = next;
    error = "";
    touched = {};
  }

  async function run(job: () => Promise<void>): Promise<void> {
    busy = true;
    error = "";
    try {
      await job();
    } catch (e) {
      error = e instanceof AuthError ? e.message : "Something went wrong saving that on this phone. Try again.";
    } finally {
      busy = false;
    }
  }

  /** After any way in: offer to bring this phone's earlier setups, else on to the first venue or Home. */
  async function afterSignIn(): Promise<void> {
    // An account used on another phone brings its venues first, so a second phone does not ask for a new one.
    await svc.syncNow().catch(() => null);
    guestVenues = await svc.guestVenueCount();
    const own = (await svc.venues()).length;
    if (guestVenues > 0) show("bring");
    else if (own === 0) show("venue");
    else onDone(false);
  }

  const signIn = (e: Event): void => {
    e.preventDefault();
    touched = { email: true, password: true };
    if (emailProblem || !password) return;
    void run(async () => {
      await svc.signInEmail({ email, password });
      await afterSignIn();
    });
  };
  const create = (e: Event): void => {
    e.preventDefault();
    touched = { name: true, email: true, password: true };
    if (name.trim() === "" || !EMAIL_PATTERN.test(cleanEmail(email)) || password.length < MIN_PASSWORD_LENGTH) return;
    void run(async () => {
      await svc.signUpEmail({ name, email, password });
      await afterSignIn();
    });
  };
  const askReset = (e: Event): void => {
    e.preventDefault();
    touched = { email: true };
    if (!EMAIL_PATTERN.test(cleanEmail(email))) return;
    void run(async () => {
      await svc.requestReset(email);
      show("sent");
    });
  };
  const setNewPassword = (e: Event): void => {
    e.preventDefault();
    touched = { password: true };
    if (!resetToken || password.length < MIN_PASSWORD_LENGTH) return;
    void run(async () => {
      await svc.confirmReset(resetToken, password);
      // The token is used up; take it out of the address so a reload does not offer it again.
      history.replaceState(null, "", location.pathname + location.search);
      await afterSignIn();
    });
  };
  const guest = (): void =>
    void run(async () => {
      await svc.continueAsGuest();
      if ((await svc.venues()).length === 0) show("venue");
      else onDone(false);
    });
  const bring = (yes: boolean): void =>
    void run(async () => {
      if (yes) await svc.adoptGuestData();
      if ((await svc.venues()).length === 0) show("venue");
      else onDone(false);
    });
  const makeVenue = (e: Event): void => {
    e.preventDefault();
    if (venueName.trim() === "") {
      touched = { venue: true };
      return;
    }
    void run(async () => {
      await svc.createVenue({ name: venueName, kind: venueKind });
      onDone(true);
    });
  };

  async function drawGoogle(): Promise<void> {
    googleNote = "";
    if (!clientId) {
      googleNote = "Google sign-in is being set up. Use email for now, or continue without an account.";
      return;
    }
    if (native || !googleHost) return;
    try {
      await drawGoogleButton(googleHost, clientId, (token) =>
        void run(async () => {
          await svc.signInGoogle(token);
          await afterSignIn();
        }),
      );
    } catch (e) {
      googleNote =
        e instanceof Error && e.message === "needs-new-app"
          ? "Google sign-in needs the newest version of the Etí app. Email and guest work here."
          : "Google sign-in needs the internet. Email and guest still work offline.";
    }
  }
  $effect(() => {
    // The button lives only on the welcome screen; draw it again when that screen comes back.
    if (step === "welcome" && googleHost) void drawGoogle();
  });
  // The suggested name goes in once, when the step opens. This used to run on every change, so
  // clearing the field to type a real name put "My church" straight back after each backspace.
  let venueSuggested = false;
  $effect(() => {
    if (step !== "venue" || venueSuggested) return;
    venueSuggested = true;
    if (venueName === "" && !hasVenue) venueName = "My church";
  });
</script>

<main class="page gate" aria-live="polite">
  {#if step === "welcome"}
    <div class="brandrow"><span class="brand"><span class="wordmark">Etí</span><span class="t-small dim">by Tesh Labs</span></span><ThemeToggle /></div>
    <div class="hero">
      <div class="bars" aria-hidden="true">
        {#each BARS as h, i (i)}<span style="height: {h * 64}px; --i: {i}; --lo: {LOW[i % LOW.length]}" class:hot={i === 4}></span>{/each}
      </div>
      <h1 class="hello">Hear the room from the seats.</h1>
      <p class="lead">Etí listens where your congregation sits and tells you the one thing to change on the mixer.</p>
    </div>
    <div class="stack">
      {#if clientId && native}
        <Button size="lg" onclick={nativeSignIn} disabled={busy}>Continue with Google</Button>
      {:else if clientId}<div class="google" bind:this={googleHost} aria-label="Continue with Google"></div>{/if}
      {#if googleNote}<p class="t-small dim note" role="status">{googleNote}</p>{/if}
      {#if error}<p class="t-small problem note" role="alert">{error}</p>{/if}
      <Button variant="primary" size="lg" onclick={() => show("signin")}>Sign in with email</Button>
      <Button size="lg" onclick={() => show("create")}>Create an account</Button>
      <Button variant="quiet" onclick={guest} disabled={busy}>Continue without an account</Button>
    </div>
  {:else if step === "signin" || step === "create"}
    <div class="top"><IconButton icon="back" label="Back" onclick={() => show("welcome")} /></div>
    <div class="head">
      <h1 class="t-title">{step === "signin" ? "Welcome back" : "Create your account"}</h1>
      <p class="t-body dim">{step === "signin" ? "Sign in to bring your venues and reports to this phone." : "Your venues and reports, kept safe and on every phone you sign in on."}</p>
    </div>
    <form class="stack-lg" onsubmit={step === "signin" ? signIn : create} novalidate>
      <div class="stack">
        {#if step === "create"}
          <TextField label="Your name" bind:value={name} autocomplete="name" error={nameProblem} onblur={() => (touched = { ...touched, name: true })} />
        {/if}
        <TextField label="Email" type="email" inputmode="email" bind:value={email} autocomplete="email" error={emailProblem} onblur={() => (touched = { ...touched, email: true })} />
        <TextField label="Password" type={showPassword ? "text" : "password"} bind:value={password} autocomplete={step === "signin" ? "current-password" : "new-password"} error={passwordProblem} onblur={() => (touched = { ...touched, password: true })}>
          {#snippet trailing()}
            <button type="button" class="show" onclick={() => (showPassword = !showPassword)} aria-pressed={showPassword}>{showPassword ? "Hide" : "Show"}</button>
          {/snippet}
        </TextField>
        {#if step === "create" && password}<p class="t-small strength strength-{strength.level}" data-testid="strength">{strength.words}</p>{/if}
        {#if error}<p class="t-small problem" role="alert">{error}</p>{/if}
      </div>
      <Button variant="primary" size="lg" type="submit" loading={busy}>{step === "signin" ? "Sign in" : "Create account"}</Button>
    </form>
    {#if step === "signin"}
      <Button variant="quiet" onclick={() => show("forgot")}>Forgot your password?</Button>
      <Button variant="quiet" onclick={() => show("create")}>New here? Create an account</Button>
    {:else}
      <Button variant="quiet" onclick={() => show("signin")}>Already have an account? Sign in</Button>
    {/if}
  {:else if step === "forgot" && svc.serverReady()}
    <div class="top"><IconButton icon="back" label="Back" onclick={() => show("signin")} /></div>
    <h1 class="t-title">Forgot your password?</h1>
    <p class="t-body dim">We will email you a link to set a new one. It works for 30 minutes.</p>
    <form class="stack-lg" onsubmit={askReset} novalidate>
      <div class="stack">
        <TextField label="Email" type="email" inputmode="email" bind:value={email} autocomplete="email" error={emailProblem} onblur={() => (touched = { ...touched, email: true })} />
        {#if error}<p class="t-small problem" role="alert">{error}</p>{/if}
      </div>
      <Button variant="primary" size="lg" type="submit" loading={busy}>Email me a link</Button>
    </form>
    <Button variant="quiet" onclick={guest} disabled={busy}>Continue without an account</Button>
  {:else if step === "sent"}
    <div class="top"><IconButton icon="back" label="Back" onclick={() => show("signin")} /></div>
    <h1 class="t-title">Check your email</h1>
    <p class="t-body">If there is an Etí account for {cleanEmail(email)}, a link to set a new password is on its way. Open it on this phone.</p>
    <p class="t-body dim">Nothing after a few minutes? Look in spam, or try again.</p>
    <Button size="lg" onclick={() => show("forgot")}>Try again</Button>
  {:else if step === "reset"}
    <h1 class="t-title">Set a new password</h1>
    <form class="stack-lg" onsubmit={setNewPassword} novalidate>
      <div class="stack">
        <TextField label="New password" type={showPassword ? "text" : "password"} bind:value={password} autocomplete="new-password" error={passwordProblem} onblur={() => (touched = { ...touched, password: true })}>
          {#snippet trailing()}
            <button type="button" class="show" onclick={() => (showPassword = !showPassword)} aria-pressed={showPassword}>{showPassword ? "Hide" : "Show"}</button>
          {/snippet}
        </TextField>
        {#if password}<p class="t-small strength strength-{strength.level}">{strength.words}</p>{/if}
        {#if error}<p class="t-small problem" role="alert">{error}</p>{/if}
      </div>
      <Button variant="primary" size="lg" type="submit" loading={busy}>Save and sign in</Button>
    </form>
    <Button variant="quiet" onclick={() => show("forgot")}>Send a new link</Button>
  {:else if step === "forgot"}
    <div class="top"><IconButton icon="back" label="Back" onclick={() => show("signin")} /></div>
    <h1 class="t-title">Forgot your password?</h1>
    <div class="stack">
      <p class="t-body">Resetting by email arrives when Etí gets its online account service. Until then, your password cannot be recovered from this phone.</p>
      <p class="t-body dim">What you can do now: try your other email, sign in with Google if you used it, continue without an account, or make a new account with a different email. Setups made without an account stay on this phone.</p>
    </div>
    <Button size="lg" onclick={() => show("create")}>Create a new account</Button>
    <Button variant="quiet" onclick={guest} disabled={busy}>Continue without an account</Button>
  {:else if step === "bring"}
    <h1 class="t-title">Bring your setups into your account?</h1>
    <p class="t-body dim">This phone already has {guestVenues} {guestVenues === 1 ? "venue" : "venues"} from before. Nothing is lost either way.</p>
    <div class="stack">
      <Button variant="primary" size="lg" loading={busy} onclick={() => bring(true)}>Bring them in</Button>
      <Button size="lg" onclick={() => bring(false)}>Keep them separate</Button>
      {#if error}<p class="t-small problem" role="alert">{error}</p>{/if}
    </div>
  {:else if step === "venue"}
    <h1 class="t-title">Name your venue</h1>
    <p class="t-body dim">The place you mix in. You can add more later.</p>
    <form class="stack-lg" onsubmit={makeVenue} novalidate>
      <div class="stack">
        <TextField label="Venue name" bind:value={venueName} error={touched["venue"] === true ? "Give the venue a name." : ""} />
        <p class="t-small kindlabel">What kind of place</p>
        <Segmented label="What kind of place" options={VENUES.map((k) => ({ value: k, label: VENUE_LABEL[k] }))} value={venueKind} onchange={(k) => (venueKind = k)} />
        {#if error}<p class="t-small problem" role="alert">{error}</p>{/if}
      </div>
      <Button variant="primary" size="lg" type="submit" loading={busy}>Set up the first setup</Button>
    </form>
  {/if}
</main>

<style>
  .gate {
    min-height: 100dvh;
    padding-top: calc(var(--s5) + env(safe-area-inset-top));
    padding-bottom: calc(var(--s5) + env(safe-area-inset-bottom));
    gap: var(--s4);
  }
  .brandrow {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: var(--touch);
  }
  .brand {
    display: flex;
    align-items: baseline;
    gap: var(--s2);
  }
  /* The glyph sits on the page edge, so its 44 px touch area overhangs the margin instead of the words. */
  .brandrow :global(.ib) {
    margin-right: -10px;
  }
  .wordmark {
    font-weight: 800;
    font-size: 24px;
    letter-spacing: -0.03em;
  }
  /* Welcome: the words are the picture, set large and left, the way a printed card is. */
  .hero {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: var(--s5);
  }
  .bars {
    display: flex;
    align-items: flex-end;
    gap: 5px;
    height: 64px;
  }
  .bars span {
    width: 8px;
    border-radius: 4px;
    background: var(--raised);
  }
  .bars span.hot {
    background: var(--act);
  }
  /* While the welcome waits the bars keep moving: one slow wave across the row, each bar dipping to its
     own low, transform only so it costs the phone next to nothing. */
  .bars span {
    transform-origin: 50% 100%;
    animation: idle 2600ms cubic-bezier(0.45, 0, 0.55, 1) infinite alternate;
    animation-delay: calc(var(--i) * -190ms);
  }
  .bars span.hot {
    animation-duration: 1900ms;
  }
  @keyframes idle {
    from {
      transform: scaleY(1);
    }
    to {
      transform: scaleY(var(--lo));
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .bars span {
      animation: none;
    }
  }
  .hello {
    margin: 0;
    font-size: 46px;
    line-height: 46px;
    font-weight: 750;
    letter-spacing: -0.04em;
    max-width: 9ch;
  }
  .lead {
    margin: 0;
    font-size: 18px;
    line-height: 26px;
    color: var(--dim);
    max-width: 30ch;
  }
  .head {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
  }
  .top {
    margin-left: -10px;
  }
  .google {
    display: flex;
    justify-content: center;
    min-height: 44px;
  }
  .note {
    text-align: center;
  }
  .problem {
    color: var(--danger);
  }
  .strength {
    font-weight: 600;
  }
  .show {
    min-width: 64px;
    min-height: 44px;
    border: 0;
    background: transparent;
    color: var(--text);
    text-decoration: underline;
    text-underline-offset: 3px;
    font-weight: 600;
    font-size: 14px;
    cursor: pointer;
  }
  .kindlabel {
    font-weight: 600;
    margin-top: var(--s2);
  }
</style>
