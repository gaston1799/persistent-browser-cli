# persistent-browser-cli

[![Sponsor](https://img.shields.io/badge/Sponsor-%E2%9D%A4%EF%B8%8F-red?style=flat-square&logo=github)](https://github.com/sponsors/gaston1799)

A Windows-focused CLI for driving a persistent Chrome profile over CDP and Playwright.

## License And Branding

Code is licensed under the MIT license. The Persistent Browser CLI and PBC names
are reserved trademarks; see `LICENSE` and `TRADEMARKS.md`.

This repo is the reusable subset of the custom browser tooling:
- launch Chrome with a persistent profile
- reuse or navigate existing tabs
- inspect pages, frames, form controls, and interact with tabs over CDP
- close duplicate tabs
- back up the persistent profile
- shut the browser down cleanly with `Browser.close`
- forward normal Playwright CLI commands when you intentionally want a separate Playwright CLI session
- check GitHub Releases for updates and pull the latest tagged release into a git checkout

## Scope

This repo intentionally does **not** include personal automation, job-search scripts, private candidate data, resumes, account exports, or site-specific application flows.

## Requirements

- Windows
- PowerShell
- Node.js / npm
- Google Chrome

## Install

```powershell
git clone <your-repo-url>
cd persistent-browser-cli
npm install
```

Optional global install from the repo folder:

```powershell
npm install -g .
```

That gives you:

```powershell
pbc --help
pbc-cli --help
persistent-browser-cli --help
cli --help
```

For local development without a full global publish, you can also use:

```powershell
npm link
```

That creates the command shims from this working copy so you can run:

```powershell
cli open https://example.com
cli cdp
cli sac
```

`cli` is convenient, but on PowerShell it collides with the built-in `Clear-Item` alias. In practice you should use `pbc` or `pbc-cli`.

For a user-local install that also verifies the environment:

```powershell
.\install.ps1 -LinkGlobal
```

Or from the CLI:

```powershell
pbc install --link-global
```

Or with the bootstrapper:

```powershell
.\dist\setup.exe --link-global
```

Optional stable-profile clone flow:

```powershell
.\install.ps1 -LinkGlobal -CloneStableChromeProfile
```

Or from the CLI:

```powershell
pbc install --link-global --clone-stable-chrome-profile
```

### Install the Codex skill

The installable skill is in [`skills/pbc`](skills/pbc). From Codex, ask the
skill installer to install `skills/pbc` from
`gaston1799/persistent-browser-cli`. It provides PBC-specific command guidance,
recovery rules, and safety boundaries while the CLI remains installed normally.

Or with the bootstrapper:

```powershell
.\dist\setup.exe --link-global --clone-stable-chrome-profile
```

That script clones the repo into `%LOCALAPPDATA%\persistent-browser-cli`, runs `npm install`, links the command globally if requested, and checks `pbc doctor`.

## Windows EXE Build

You can also build a Windows executable:

```powershell
npm install
npm run build:exe
```

That writes:

```powershell
dist\pbc.exe
dist\setup.exe
```

Example:

```powershell
.\dist\pbc.exe --help
.\dist\pbc.exe doctor
.\dist\setup.exe --help
```

Important constraints:

- `pbc.exe` is the runtime CLI.
- `setup.exe` is the installer/bootstrapper.
- Neither EXE is a fully standalone packaged app.
- It still expects the repo's installed dependencies to exist, so run `npm install` first.
- In practice, `dist\pbc.exe` resolves `playwright-core` from the repo's `node_modules` directory.
- The build process uses Node's single-executable application workflow plus `postject` on Node versions that do not yet support `--build-sea` directly.
- On Windows, the build may print a signature warning after injection. That is expected for a local unsigned build.
- `setup.exe` downloads a portable Node.js LTS build into the user profile if Node is missing, refreshes PATH, and then runs the repo bootstrap flow.

## Persistent Profile Setup

By default the CLI uses:

- Chrome executable:
  `C:\Program Files\Google\Chrome\Application\chrome.exe`
- persistent profile dir:
  `%USERPROFILE%\.codex\pbcDataDir\profiles\default`
- backup dir:
  `%USERPROFILE%\.codex\pbcDataDir\backups`
- CDP port:
  `9222`

You can override any of these with environment variables:

```powershell
$env:PBC_CHROME_EXE = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
$env:PBC_DATA_ROOT = "$env:USERPROFILE\.codex\pbcDataDir"
$env:PBC_USER_DATA_DIR = 'D:\browser-profiles\my-profile'
$env:PBC_BACKUP_ROOT = 'D:\browser-profiles\backups'
$env:PBC_CDP_PORT = '9333'
$env:PBC_CDP_TIMEOUT_MS = '10000'
$env:PBC_OPEN_TIMEOUT_MS = '120000'
$env:PBC_LAUNCH_TIMEOUT_MS = '120000'
$env:PBC_PWCLI_SESSION = 'my-browser-session'
```

For machine-specific defaults that should not be committed, create `config.local.json` in the repo root. Example:

```json
{
  "USER_DATA_DIR": "C:\\Users\\yourname\\playwright-persistent-contexts\\chrome-jobhunt",
  "DEFAULT_CDP_PORT": 9223
}
```

`config.local.json` is ignored by git and is applied after built-in defaults but before environment variables.

## First Run

Open Chrome with the persistent profile:

```powershell
cd persistent-browser-cli
node cli.js open https://mail.google.com
```

If the default Codex profile directory does not exist, `pbc open` prompts you to clone an installed Chrome channel profile or create an empty profile. The clone target is stable across runs: `%USERPROFILE%\.codex\pbcDataDir\profiles\default`.

Use flags to avoid the prompt:

```powershell
pbc open https://mail.google.com --profile-source stable
pbc open https://mail.google.com --profile-source beta
pbc open https://mail.google.com --profile-source dev
pbc open https://mail.google.com --profile-source canary
pbc open https://mail.google.com --profile-source empty
pbc open https://mail.google.com --profile-source "D:\Chrome\User Data"
```

Close Chrome before cloning from an existing Chrome profile. Use `--no-profile-clone` to create an empty default profile without prompting.

Log in normally in that Chrome window. When Chrome is closed cleanly, the login state remains in the profile directory.

## Core Commands

Open or reuse a tab:

```powershell
pbc open https://mail.google.com
pbc open https://example.com --reuse
```

`pbc open` polls every 500 ms until CDP exposes a usable page target before returning, so follow-up commands can be chained in the same one-liner. Set `PBC_OPEN_TIMEOUT_MS` if a very slow machine needs more than the default 120 seconds.

If CDP is reachable but the browser exposes **no page targets** (a background or wedged Chrome still holding the profile), `pbc open` no longer waits out the whole timeout. It detects that state after about 2 seconds, creates a tab directly over the CDP HTTP endpoint (`PUT /json/new`, falling back to `GET`), and if that also fails it exits within about 6 seconds with a reason-specific message pointing at `pbc sac`. If CDP answers the version probe but the browser target is unusable, `pbc open` now falls through to a fresh launch instead of aborting with a raw Playwright stack trace.

`PBC_LAUNCH_TIMEOUT_MS` (default 120000) bounds the Chrome launcher script, so a hung launcher is killed and reported rather than blocking forever.

Check whether CDP is up:

```powershell
pbc cdp
```

Run a quick environment check:

```powershell
pbc doctor
```

This verifies the effective Chrome path, profile path, backup path, command shims, and whether the configured CDP endpoint is reachable. It also reports when multiple PBC shim directories are present on `PATH`, because Windows silently runs the first (possibly stale) installation. Re-running `setup.exe --link-global` or `install.ps1 -LinkGlobal` removes stale PBC-only shims from an inactive bundled Node directory and moves the active npm prefix to the front of the user `PATH`.

Check for updates:

```powershell
pbc update --check-only
```

Pull the latest tagged release into this git checkout:

```powershell
pbc update
```

On startup, `pbc` prints a non-blocking update notice if GitHub Releases reports a newer tag. Set `PBC_SKIP_UPDATE_CHECK=1` to disable that check for scripts or offline use.

List and reuse tabs:

```powershell
pbc tab list
pbc tab list --all
pbc tab activate 2
pbc tab goto active https://mail.google.com
pbc tab close 2
pbc tab prune
```

By default, `pbc tab list` hides Chrome internal/system pages like omnibox popups and extension pages. Use `--all` when you want the raw full tab list.

Inspect frames and form controls:

```powershell
pbc tab frames active
pbc tab inspect active
pbc tab inspect active --frame gmail
```

`--frame` matches Playwright frame names and URLs first, then falls back to the parent DOM iframe element's `id`, `name`, `src`, `title`, and `aria-label`. This helps with cross-origin frames that appear blank in raw frame metadata.

Drive the already-open persistent Chrome tab directly over CDP:

```powershell
pbc tab snapshot active
pbc tab text active
pbc tab click active e3
pbc tab rclick active e3
pbc tab drag active e3 to e4
pbc tab fill active e7 "gaston@example.com"
pbc tab type active e7 "747157"
pbc tab upload active e3 "C:\Users\Naqua\Desktop\a.png" "C:\Users\Naqua\Desktop\b.png"
pbc tab download active http://example.com/file.zip .\output\file.zip
pbc tab download active "download binary" .\output\file.bin
pbc tab pdf active .\output\page.pdf
pbc tab hold active e0 --hold-ms 1200
pbc tab test-hold active e0 --hold-ms 10000
pbc tab screenshot active .\output\page.png
pbc tab eval active "document.title"
```

These commands attach to the Chrome instance started by `pbc open`, so they use the same logged-in persistent profile and the same tabs. They do not go through `pbc pw`.

`pbc tab type` sends real keystrokes one at a time (`--delay-ms N`, default 40ms)
and is the right tool for Svelte/React controlled inputs where `fill` alone does
not update framework state; `--clear` empties the field before typing.
`pbc tab upload` sets file paths directly via CDP, so the OS file picker is never
shown. The ref may point either to an `<input type="file">` or to a visible
Import/Upload button that opens a file chooser; PBC intercepts that chooser and
assigns the files in the same command. Pass one or more absolute paths; multiple
files only work when the page's chooser supports multiple files.
`pbc tab download` fetches a URL in-page (session cookies apply) or clicks a
link and captures the download; the output path is optional and defaults to
`output\pbc-downloads\` with the server-provided filename.
`pbc tab pdf` prints the current page to PDF over CDP (`Page.printToPDF`),
optionally with `--landscape`, `--scale <n>`, `--paper-width <n>`, `--paper-height <n>`, and `--pages <ranges>`.
`pbc tab wait-until --regex <pattern>` waits until the page text matches a
regular expression, e.g. `pbc tab wait-until active "" --regex "order #[0-9]+ confirmed" --timeout 30000`.
`pbc tab text --include-values` appends non-password input values to the dump.
Refs from `snapshot` are verified at action time: if a ref went stale the command
fails fast (<5s) with a one-line diff (old vs new element) instead of looping on a
30s actionability wait. Quoted URLs/args from cmd.exe have stray surrounding
quotes stripped automatically.

Snapshots also hit-test visible controls. JSON output reports `clickability` as
`clear`, `offscreen`, or `intercepted`; intercepted controls include an
`interceptedBy` summary of the dialog or overlay receiving the click. Ref clicks
repeat that hit-test immediately before dispatch and fail with the blocker’s id,
role, label, and text instead of silently clicking the wrong layer. Dismiss only
a recognized blocker, take a fresh snapshot, and retry.

`snapshot` is read-only with respect to the page DOM. Main-frame snapshots use
a lightweight direct page-CDP evaluation and keep their ref metadata outside
the page. Main-frame clicks by snapshot ref use the same direct path. Explicit
iframe snapshots retain the Playwright path. Ref metadata is keyed by page URL
as well as transient tab id so tab renumbering does not redirect a fresh ref to
the wrong page.

Commands that go through Playwright (`fill`, `type`, clicks by selector or text,
`press`, `hover`, `--frame`) attach without Playwright's test defaults. Those force
the light theme and focus on every open tab, which makes sites that reload on a
theme change drop unsaved input when Chrome is in dark mode.

A target with an attribute test is a CSS selector even if its value has spaces, for
example `input[placeholder="Search across your channel"]`. Prefix other selectors
that contain spaces with `css=`, and force the other readings with `text=`,
`label=`, or `placeholder=`.

Trace a tab command when debugging browser automation:

```powershell
pbc tab click active e3 --trace
pbc tab fill active e7 "gaston@example.com" --trace
pbc tab eval active "document.title" --trace
pbc trace latest
pbc trace list
```

`--trace` writes a debugging bundle under `output\pbc-traces\...` by default. Each bundle includes `trace.json`, before/after screenshots, before/after page text, and after-command snapshots. The before capture intentionally skips a fresh snapshot so ref-based commands keep using the refs from your latest explicit `pbc tab snapshot`.

Use `--trace-dir <path>` to choose an output folder:

```powershell
pbc tab click active e3 --trace --trace-dir .\output\my-trace
```

## Smoke Test Proof

When changing browser behavior, run a short smoke test and commit visual proof when the check produces a screenshot.

```powershell
pbc open about:blank
pbc tab eval active 'document.body.innerHTML = `<label>Name <input aria-label="Name"></label><button id="go" onclick="document.querySelector(''#out'').textContent=document.querySelector(''input'').value">Go</button><div id="out"></div>`; "ready"'
pbc tab snapshot active
pbc tab fill active e0 Gaston
pbc tab click active e1
pbc tab text active
pbc tab screenshot active .\photos\pbc-smoke.png
pbc sac
```

Expected visual proof:

<img src="https://cdn.jsdelivr.net/gh/gaston1799/persistent-browser-cli@main/photos/pbc-smoke.png" alt="persistent-browser-cli smoke test proof" width="720">

If a smoke check is not visual, paste the terminal output instead. For example:

```text
CDP: UP (http://127.0.0.1:9223)
[pbc] Filled ref "e0" using fill.
[pbc] Clicked ref "e1".
Name Go
Gaston
```

Useful variants:

```powershell
pbc tab snapshot active --frame gmail
pbc tab snapshot active --json
pbc tab text active --json
pbc tab screenshot active --full-page
pbc tab eval active "Array.from(document.links).map(a => a.href)" --json
```

## Cinematic browser demos (beta)

The beta cinematic mode records a scripted walkthrough from the logged-in
persistent Chrome profile, captures marked screenshots, exports narration cues,
and encodes an MP4 when FFmpeg is available.

```powershell
pbc cinematic doctor
pbc cinematic example .\cinematic.example.json
pbc cinematic run .\cinematic.example.json --tab active
```

Each run writes frames, `manifest.json`, narration files, marked screenshots,
and (when FFmpeg is installed) an MP4 under `output\cinematic\<name>`. To attach
an existing WAV or MP3 narration track:

```powershell
pbc cinematic stitch .\output\cinematic\product-demo\product-demo.mp4 .\voiceover.wav
```

Supported scene actions are `goto`, `click`, `fill`, `press`, `scroll`, and
`pause`. A cinematic script actively controls the selected tab and may navigate
or submit UI actions. Review scripts before running them, use a disposable tab
for experiments, and add sensitive selectors to the top-level `redact` list.
This interface and output schema may change while the feature is beta.

## Download-Safety And Risk Inspection

For unfamiliar sites, use the native diagnostic commands before interacting with download buttons. They inspect the current browser session and redact cookies and authorization headers.

```powershell
pbc tab classify active --json
pbc tab state active --json
pbc tab unhide active --json
pbc net watch active --install
pbc net watch active --log --json
pbc tab cert active --json
pbc tab headers active --json
```

`tab state` summarizes Vue/React component keys, storage keys, and cookie names without returning cookie values. `tab unhide` only disables invisible pointer-intercepting overlays and closes native dialogs; it never enables disabled controls or forges task completion.

To avoid PowerShell and cmd quoting problems, supply JavaScript or regular expressions through a file or base64 rather than raw inline source:

```powershell
pbc tab eval active --file .\inspect-page.js --json
pbc tab grep-js active --pattern-file .\pattern.txt --json
pbc tab state active --keys-file .\state-keys.txt --json
```

Use a separate clean profile for risky research:

```powershell
pbc profile clone --clean risky-download --open "https://example.com" --port 9224
pbc tab classify active --port 9224 --json
```

`snapshot` prints stable refs like `e0`, `e1`, `e2`. Use those refs immediately with `click` or `fill`. Re-run `snapshot` after navigation, reloads, or large DOM changes because refs can go stale.

Graceful shutdown:

```powershell
pbc saveandclose
```

Short alias:

```powershell
pbc sac
```

This closes tabs first and then sends DevTools `Browser.close` so Chrome can flush the persistent profile to disk without a forced kill.

Back up the profile:

```powershell
pbc backup
```

Back up after force-closing Chrome instances that are using the same profile:

```powershell
pbc backup --kill
```

## Playwright CLI Passthrough

The `pw` command forwards to `playwright-cli`, defaulting to:
- Chrome
- headed mode
- session name `persistent-browser-cli`

It does **not** automatically force `--persistent` or `--profile`. That is intentional. The installed Playwright CLI version does not reliably hand off between a Playwright-managed browser and the separate CDP browser started by `pbc open`, and forcing the same profile directory causes browser-lock conflicts.

Examples:

```powershell
pbc pw open https://example.com
pbc pw list --all
pbc pw close-all
```

If you want a persistent Playwright profile, pass it explicitly:

```powershell
pbc pw open https://example.com --persistent --profile C:\path\to\profile
```

Do not point that at the same profile directory that `pbc open` is already using.

The `@playwright/cli` session model is version-sensitive. On some machines, `open` keeps a live session you can continue to drive; on others, the session may already be closed by the time the next command runs. Use `pbc pw list --all` to confirm the browser is actually still open before assuming follow-up commands like `snapshot` or `click` will attach.

If a ref-based command fails, the wrapper automatically runs a fresh `snapshot` so you can keep going.

For day-to-day work against your logged-in persistent Chrome, prefer the CDP-native commands:

```powershell
pbc open https://example.com
pbc tab snapshot active
pbc tab click active e0
```

Use `pbc pw` only when you intentionally want the external Playwright CLI workflow.

## Recommended Workflow

1. `pbc open <url>`
2. log in or navigate manually
3. `pbc tab list`
4. `pbc tab snapshot active` or `pbc tab inspect active` if you need to understand the page
5. `pbc tab click/fill/text/eval` for automation inside the same persistent Chrome instance
6. `pbc pw ...` only for Playwright CLI work in its own session
7. `pbc sac` when you are done

## Notes

- Do **not** run two separate Chrome processes against the same `PBC_USER_DATA_DIR` at the same time.
- Using multiple tabs in the same browser is fine.
- The PowerShell launch/backup scripts are Windows-specific by design.
- For PATH-based everyday use, `npm link` plus `pbc` / `pbc-cli` is still the cleaner workflow than calling the built EXE directly.
- `pbc update` expects a git checkout. If you installed only from a binary asset, use the installer again or replace the binary with the newest release asset.
- `pbc install` is the preferred first-run bootstrap command when you want one command that clones the repo, installs dependencies, and links `pbc` onto PATH.
