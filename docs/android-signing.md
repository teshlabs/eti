# Signing the Android app from your phone

A release APK has to be signed with a key that only you hold. Android uses the key to
decide that an update really comes from you, so if you lose it you cannot update the
installed app; people would have to uninstall and install fresh. Make the key once, keep a
backup, and never put it in the repo.

You need only your phone. Nothing here needs a computer.

## 1. Make the key in a Codespace

1. Open the repo on github.com in your phone browser. Tap the green Code button, then
   Codespaces, then Create codespace on main. If the page is cramped, choose "Desktop
   site" in the browser menu first.
2. When the terminal appears at the bottom, paste this one line. Change the two words
   in capitals first: use a password you will remember, and keep both passwords the same
   to make things simple.

   ```
   keytool -genkeypair -v -keystore eti-release.jks -alias eti -keyalg RSA -keysize 4096 -validity 10000 -storepass CHOOSE_A_PASSWORD -keypass CHOOSE_A_PASSWORD -dname "CN=Eti, O=Tesh Labs"
   ```

   It prints a summary and makes a file called `eti-release.jks`. The key lasts about
   27 years.
3. Turn it into text you can paste:

   ```
   base64 -w0 eti-release.jks
   ```

   This prints one very long line. Press and hold on it to select it, then copy.

## 2. Save the four secrets

On github.com open the repo, then Settings, then Secrets and variables, then Actions,
then New repository secret. Add these four, with these exact names:

| Name | Value |
| --- | --- |
| `ETI_KEYSTORE_BASE64` | the long line from step 3 |
| `ETI_KEYSTORE_PASSWORD` | the password you chose |
| `ETI_KEY_ALIAS` | `eti` |
| `ETI_KEY_PASSWORD` | the same password |

## 3. Back up the key before you delete the Codespace

The Codespace is thrown away after a while, and the secrets above cannot be read back
once saved. So the long line from step 3 is the only copy.

1. Paste the long line into a note in a password manager, or send it to yourself in a
   private message you will not delete. Add the password next to it.
2. Optionally, in the Codespace, right-click `eti-release.jks` in the file list and
   choose Download, then keep the file somewhere safe.
3. Delete the Codespace: github.com/codespaces, tap the three dots, Delete.

Do not commit `eti-release.jks`. The repo ignores `*.jks` and `*.keystore` so an accident
is unlikely, but check before you push.

## 4. Build a release

Release builds happen when a version tag is pushed. From the Codespace, or from the GitHub
website under Releases, then Draft a new release, create a tag such as `v0.1.0` on main.
The Android workflow builds, checks the signature and uploads `eti-v0.1.0.apk` as an
artifact on the run. Open the run under the Actions tab, scroll to Artifacts, and
download it.

If a secret is missing the run stops straight away and names which one.

## Debug builds: one fixed key

Debug APKs from main must all carry the same signature. If each build used a fresh key, a
newer APK could not install over an older one, and Google Sign-In (which checks the
certificate fingerprint) could never be set up. So there is one debug key, kept only as
GitHub Actions secrets, never in the repo.

Make it once, the same way as the release key (steps 1 to 3 above), with a different file and
alias:

```
keytool -genkeypair -v -keystore eti-debug.jks -alias etidebug -keyalg RSA -keysize 2048 -validity 10000 -storepass CHOOSE_A_PASSWORD -keypass CHOOSE_A_PASSWORD -dname "CN=Eti Debug, O=Tesh Labs"
base64 -w0 eti-debug.jks
```

Add four more secrets under Settings, Secrets and variables, Actions:

| Name | Value |
| --- | --- |
| `ETI_DEBUG_KEYSTORE_BASE64` | the long line |
| `ETI_DEBUG_KEYSTORE_PASSWORD` | the password you chose |
| `ETI_DEBUG_KEY_ALIAS` | `etidebug` |
| `ETI_DEBUG_KEY_PASSWORD` | the same password |

Back it up as in step 3. Until the secrets exist the workflow still builds, but warns and signs
with a throwaway key, so that APK will not install over the previous one.

To read the fingerprint Google needs (Part D), run in the Codespace:

```
keytool -list -v -keystore eti-debug.jks -alias etidebug
```

The SHA-1 line is the one. Installing a debug build signed with this key over one signed with
a throwaway key needs one uninstall first; after that, updates install over each other.
