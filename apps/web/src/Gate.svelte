<script lang="ts">
  import { PrimaryButton, GlassButton } from "./ui";
  import { drawGoogleButton } from "./lib/accounts/google-button";
  import { googleClientId } from "./lib/accounts/google";
  import { MIN_PASSWORD_LENGTH, EMAIL_PATTERN, cleanEmail, passwordStrength } from "./lib/accounts/password";
  import type { AccountService } from "./lib/accounts/service";
  import { AuthError } from "./lib/accounts/types";
  import { VENUES, VENUE_LABEL, type VenueType } from "./lib/venue";

  /**
   * Everything before Home: the welcome, signing in, making an account, forgot password, and naming
   * the first venue. A volunteer is never blocked: "Continue without an account" is on the first screen
   * and works offline.
   */
  let { svc, hasVenue, onDone }: { svc: AccountService; hasVenue: boolean; onDone: (createdVenue: boolean) => void } = $props();

  type Step = "welcome" | "signin" | "create" | "forgot" | "bring" | "venue";
  let step = $state<Step>("welcome");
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
    if (!googleHost) return;
    try {
      await drawGoogleButton(googleHost, clientId, (token) =>
        void run(async () => {
          await svc.signInGoogle(token);
          await afterSignIn();
        }),
      );
    } catch {
      googleNote = "Google sign-in needs the internet. Email and guest still work offline.";
    }
  }
  $effect(() => {
    // The button lives only on the welcome screen; draw it again when that screen comes back.
    if (step === "welcome" && googleHost) void drawGoogle();
  });
  $effect(() => {
    if (step === "venue" && venueName === "") venueName = hasVenue ? "" : "My church";
  });
</script>

<main class="gate k-screen" aria-live="polite">
  {#if step === "welcome"}
    <div class="hero">
      <svg class="mark" width="64" height="64" viewBox="96 96 320 320" role="img" aria-label="Etí" fill="none" stroke="currentColor" stroke-width="22" stroke-linecap="round">
        <path d="M176 360V188a80 80 0 0 1 160 0v28" /><path d="M336 216c0 56-40 64-40 112a56 56 0 0 1-56 56" /><path d="M256 188v68" />
      </svg>
      <h1>Etí</h1>
      <p class="lead">Listens from where your congregation sits, and tells you what to change on the mixer.</p>
    </div>
    <div class="actions">
      {#if clientId}<div class="google" bind:this={googleHost} aria-label="Continue with Google"></div>{/if}
      {#if googleNote}<p class="note" role="status">{googleNote}</p>{/if}
      {#if error}<p class="problem note" role="alert">{error}</p>{/if}
      <PrimaryButton size="fix" onclick={() => show("signin")}>Sign in with email</PrimaryButton>
      <GlassButton size="fix" onclick={() => show("create")}>Create an account</GlassButton>
      <button type="button" class="quiet" onclick={guest} disabled={busy}>Continue without an account</button>
    </div>
  {:else if step === "signin" || step === "create"}
    <button type="button" class="back" onclick={() => show("welcome")}>Back</button>
    <h1 class="h">{step === "signin" ? "Sign in" : "Create your account"}</h1>
    <form onsubmit={step === "signin" ? signIn : create} novalidate>
      {#if step === "create"}
        <label>Your name<input autocomplete="name" bind:value={name} onblur={() => (touched = { ...touched, name: true })} aria-invalid={nameProblem !== ""} aria-describedby="e-name" /></label>
        <p id="e-name" class="problem" role="alert">{nameProblem}</p>
      {/if}
      <label>Email<input type="email" inputmode="email" autocomplete="email" autocapitalize="off" bind:value={email} onblur={() => (touched = { ...touched, email: true })} aria-invalid={emailProblem !== ""} aria-describedby="e-mail" /></label>
      <p id="e-mail" class="problem" role="alert">{emailProblem}</p>
      <label
        >Password
        <span class="pw"
          ><input type={showPassword ? "text" : "password"} autocomplete={step === "signin" ? "current-password" : "new-password"} bind:value={password} onblur={() => (touched = { ...touched, password: true })} aria-invalid={passwordProblem !== ""} aria-describedby="e-pw" />
          <button type="button" class="show" onclick={() => (showPassword = !showPassword)} aria-pressed={showPassword}>{showPassword ? "Hide" : "Show"}</button></span
        ></label
      >
      <p id="e-pw" class="problem" role="alert">{passwordProblem}</p>
      {#if step === "create" && password}<p class="hint strength-{strength.level}" data-testid="strength">{strength.words}</p>{/if}
      {#if error}<p class="problem" role="alert">{error}</p>{/if}
      <PrimaryButton size="fix" disabled={busy}>{step === "signin" ? "Sign in" : "Create account"}</PrimaryButton>
    </form>
    {#if step === "signin"}
      <button type="button" class="quiet" onclick={() => show("forgot")}>Forgot your password?</button>
      <button type="button" class="quiet" onclick={() => show("create")}>New here? Create an account</button>
    {:else}
      <button type="button" class="quiet" onclick={() => show("signin")}>Already have an account? Sign in</button>
    {/if}
  {:else if step === "forgot"}
    <button type="button" class="back" onclick={() => show("signin")}>Back</button>
    <h1 class="h">Forgot your password?</h1>
    <p class="lead">Resetting by email arrives when Etí gets its online account service. Until then, your password cannot be recovered from this phone.</p>
    <p class="lead">What you can do now: try your other email, sign in with Google if you used it, continue without an account, or make a new account with a different email. Setups made without an account stay on this phone.</p>
    <GlassButton size="fix" onclick={() => show("create")}>Create a new account</GlassButton>
    <button type="button" class="quiet" onclick={guest} disabled={busy}>Continue without an account</button>
  {:else if step === "bring"}
    <h1 class="h">Bring your setups into your account?</h1>
    <p class="lead">This phone already has {guestVenues} {guestVenues === 1 ? "venue" : "venues"} from before. Nothing is lost either way.</p>
    <PrimaryButton size="fix" disabled={busy} onclick={() => bring(true)}>Bring them in</PrimaryButton>
    <GlassButton size="fix" onclick={() => bring(false)}>Keep them separate</GlassButton>
    {#if error}<p class="problem" role="alert">{error}</p>{/if}
  {:else if step === "venue"}
    <h1 class="h">Name your venue</h1>
    <p class="lead">The place you mix in. You can add more later.</p>
    <form onsubmit={makeVenue} novalidate>
      <label>Venue name<input bind:value={venueName} aria-invalid={touched["venue"] === true} aria-describedby="e-venue" /></label>
      <p id="e-venue" class="problem" role="alert">{touched["venue"] ? "Give the venue a name." : ""}</p>
      <fieldset>
        <legend>What kind of place</legend>
        <div class="kinds">
          {#each VENUES as k (k)}
            <button type="button" role="radio" aria-checked={venueKind === k} class="kind" class:on={venueKind === k} onclick={() => (venueKind = k)}>{VENUE_LABEL[k]}</button>
          {/each}
        </div>
      </fieldset>
      {#if error}<p class="problem" role="alert">{error}</p>{/if}
      <PrimaryButton size="fix" disabled={busy}>Set up the first setup</PrimaryButton>
    </form>
  {/if}
</main>

<style>
  .gate {
    min-height: 100dvh;
    box-sizing: border-box;
    padding: calc(24px + env(safe-area-inset-top)) 24px calc(24px + env(safe-area-inset-bottom));
    display: flex;
    flex-direction: column;
    gap: 16px;
    max-width: 440px;
    margin: 0 auto;
    color: var(--text);
  }
  .hero {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    text-align: center;
  }
  .mark {
    color: var(--text);
  }
  h1 {
    margin: 0;
    font-size: 40px;
    font-weight: 700;
    letter-spacing: -0.02em;
  }
  h1.h {
    font-size: 28px;
  }
  .lead {
    margin: 0;
    font-size: 17px;
    line-height: 1.45;
    color: var(--text2, var(--text));
    max-width: 30ch;
  }
  .actions,
  form {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .google {
    display: flex;
    justify-content: center;
    min-height: 44px;
  }
  label,
  legend {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 14px;
    font-weight: 600;
  }
  input {
    box-sizing: border-box;
    height: 52px;
    width: 100%;
    padding: 0 14px;
    font: inherit;
    font-size: 17px;
    font-weight: 400;
    color: var(--text);
    background: var(--fill, transparent);
    border: 1px solid var(--line, currentColor);
    border-radius: 14px;
  }
  input[aria-invalid="true"] {
    border-color: var(--danger, #ff6b5e);
  }
  input:focus-visible,
  button:focus-visible {
    outline: 2px solid var(--acc);
    outline-offset: 2px;
  }
  .pw {
    position: relative;
    display: block;
  }
  .pw input {
    padding-right: 72px;
  }
  .show {
    position: absolute;
    right: 0;
    top: 0;
    height: 52px;
    min-width: 64px;
  }
  .problem {
    margin: -6px 0 0;
    min-height: 0;
    font-size: 14px;
    color: var(--danger, #ff6b5e);
  }
  .problem:empty {
    display: none;
  }
  .hint {
    margin: -6px 0 0;
    font-size: 14px;
  }
  .note {
    margin: 0;
    font-size: 14px;
    text-align: center;
  }
  .back,
  .quiet,
  .show {
    min-height: 44px;
    background: none;
    border: 0;
    color: var(--text);
    font: inherit;
    font-size: 15px;
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .back {
    align-self: flex-start;
    text-decoration: none;
    font-weight: 600;
  }
  fieldset {
    border: 0;
    padding: 0;
    margin: 0;
  }
  .kinds {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
    margin-top: 8px;
  }
  .kind {
    min-height: 48px;
    border-radius: 14px;
    border: 1px solid var(--line, currentColor);
    background: none;
    color: var(--text);
    font: inherit;
    font-size: 15px;
    cursor: pointer;
  }
  .kind.on {
    background: var(--acc);
    color: var(--accText);
    border-color: transparent;
    font-weight: 700;
  }
</style>
