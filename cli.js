#!/usr/bin/env node
/* eslint-disable no-console */

const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const readline = require("node:readline/promises");
const { spawnSync } = require("node:child_process");
const {
  CHROME_EXE,
  DATA_ROOT,
  BLOCK_DOMAINS,
  DEFAULT_CDP_PORT,
  DEFAULT_PWCLI_SESSION,
  USER_DATA_DIR,
  USER_DATA_DIR_IS_DEFAULT,
  BACKUP_ROOT,
} = require("./config");
const {
  checkForUpdate,
  installRepo,
} = require("./update");
const {
  activateTab,
  clickTab,
  dragTab,
  closeTab,
  downloadTab,
  evalTab,
  fillTab,
  gotoTab,
  listCdpTargets,
  healStalledTabs,
  unstickTab,
  deflateTab,
  hoverTab,
  pressKey,
  holdTab,
  testHoldTab,
  inspectFields,
  listFrames,
  listTabs,
  pdfTab,
  pruneDuplicateTabs,
  saveAndCloseBrowser,
  screenshotTab,
  snapshotTab,
  textTab,
  typeTab,
  uploadTab,
  reuseOrOpenTab,
} = require("./tab_tools");
const {
  certificateTab,
  classifyTab,
  grepJsTab,
  headersTab,
  stateTab,
  unhideTab,
  waitUntilTab,
  watchNetwork,
} = require("./risk_tools");
const {
  ffmpegAvailable,
  runCinematic,
  stitchVoiceover,
  writeExample,
} = require("./cinematic_tools");

const ROOT = __dirname;
const SELF_REPO = process.env.PBC_GITHUB_REPO || "gaston1799/persistent-browser-cli";
const PBC_VERSION = process.env.PBC_VERSION || "0.0.0";
let seaApi = null;

try {
  seaApi = require("node:sea");
} catch {}

// Ends the current command. process.exit() here would tear Node down while the CDP
// WebSocket is still closing, which on Windows aborts with "Assertion failed:
// !(handle->flags & UV_HANDLE_CLOSING)" and replaces the exit code of a command that
// worked. Unwind to main() instead and let Node exit once its sockets are closed.
class CliExit extends Error {
  constructor(code) {
    super(`exit ${code}`);
    this.code = code;
  }
}

function exit(code = 0) {
  throw new CliExit(code);
}

function finish(code) {
  process.exitCode = code;
  // Fallback only: unref'd, so it never delays an exit, but a leaked handle cannot
  // keep a finished command alive.
  setTimeout(() => process.exit(code), 3000).unref();
}

function usage(exitCode = 0) {
  const txt = `
persistent-browser-cli

Usage:
  pbc open [url] [--port 9222] [--reuse] [--match "<text>"] [--tab <id>] [--profile-source stable|beta|dev|canary|empty|<path>] [--no-profile-clone]
  pbc cdp [--port 9222]
  pbc doctor [--port 9222]
  pbc saveandclose [--port 9222]
  pbc sac [--port 9222]
  pbc backup [--kill]
  pbc update [--check-only] [--port 9222]
  pbc install [--repo-url <url>] [--install-root <path>] [--link-global] [--clone-stable-chrome-profile]
  pbc profile clone --clean <name> [--open <url>] [--port 9224]

  pbc tab list [--all] [--port 9222]
  pbc tab targets [--port 9222]
  pbc tab heal [--threshold-gb N] [--port 9222]
  pbc tab activate <id|match> [--port 9222]
  pbc tab goto <id|match|active> <url> [--trace] [--trace-dir <path>] [--port 9222]
  pbc tab close <id|match> [--port 9222]
  pbc tab frames <id|match|active> [--port 9222]
  pbc tab inspect <id|match|active> [--frame <name-or-url>] [--port 9222]
  pbc tab snapshot <id|match|active> [--frame <name-or-url>] [--json] [--trace] [--trace-dir <path>] [--port 9222]
  pbc tab text <id|match|active> [--frame <name-or-url>] [--include-values] [--json] [--trace] [--trace-dir <path>] [--port 9222]
  pbc tab click <id|match|active> <ref|selector|text> [--frame <name-or-url>] [--trace] [--trace-dir <path>] [--port 9222]
  pbc tab rclick <id|match|active> <ref|selector|text> [--frame <name-or-url>] [--trace] [--trace-dir <path>] [--port 9222]
  pbc tab drag <id|match|active> <from-ref> <to-ref> [--trace] [--trace-dir <path>] [--port 9222]
  pbc tab hold <id|match|active> <ref|selector|text> [--hold-ms N] [--until-gone [<selector>]] [--until-visible <selector>] [--until-text <text>] [--timeout-ms N] [--frame <name-or-url>] [--trace] [--trace-dir <path>] [--port 9222]
  pbc tab test-hold <id|match|active> <ref|selector|text> [--hold-ms N] [--timeout-ms N] [--frame <name-or-url>] [--trace] [--trace-dir <path>] [--port 9222]
  pbc tab fill <id|match|active> <ref|selector|label> <value> [--frame <name-or-url>] [--trace] [--trace-dir <path>] [--port 9222]
  pbc tab type <id|match|active> <ref|selector|label> <text> [--delay-ms N] [--clear] [--frame <name-or-url>] [--trace] [--trace-dir <path>] [--port 9222]
  pbc tab upload <id|match|active> <ref|selector|text> <absolute-file-path...> [--frame <name-or-url>] [--trace] [--trace-dir <path>] [--port 9222]
  pbc tab download <id|match|active> <url|ref|selector|text> [output-path] [--frame <name-or-url>] [--trace] [--trace-dir <path>] [--port 9222]
  pbc tab pdf <id|match|active> [path] [--landscape] [--scale <n>] [--paper-width <n>] [--paper-height <n>] [--pages <ranges>] [--port 9222]
  pbc tab press <id|match|active> <key> [--frame <name-or-url>] [--trace] [--trace-dir <path>] [--port 9222]
  pbc tab screenshot <id|match|active> [path] [--full-page] [--trace] [--trace-dir <path>] [--port 9222]
  pbc tab eval <id|match|active> <javascript> [--frame <name-or-url>] [--json] [--trace] [--trace-dir <path>] [--port 9222]
  pbc tab eval <id|match|active> --file <javascript-file> [--frame <name-or-url>] [--json] [--port 9222]
  pbc tab eval <id|match|active> --base64 <base64-javascript> [--frame <name-or-url>] [--json] [--port 9222]
  pbc tab classify <id|match|active> [--json] [--port 9222]
  pbc tab state <id|match|active> [--keys-file <regex-file>|--keys-base64 <base64-regex>] [--json] [--port 9222]
  pbc tab unhide <id|match|active> [--json] [--port 9222]
  pbc tab grep-js <id|match|active> --pattern-file <regex-file>|--pattern-base64 <base64-regex> [--chunks] [--json] [--port 9222]
  pbc tab wait-until <id|match|active> <selector|text> [--regex <pattern>] [--enabled] [--timeout <ms>] [--frame <name-or-url>] [--json] [--port 9222]
  pbc tab cert <id|match|active> [--json] [--port 9222]
  pbc tab headers <id|match|active> [--json] [--port 9222]
  pbc tab prune [--port 9222] [--keep <id|match>]
  pbc tab unstick <id|match|active> [--reopen] [--port 9222]
  pbc tab deflate <id|match|active> [--port 9222]
  pbc tab hover <id|match|active> <ref|selector|text> [--highlight-ms N] [--no-highlight] [--frame <name-or-url>] [--json] [--port 9222]

  pbc net watch <id|match|active> [--install|--log|--clear] [--json] [--port 9222]

  pbc block [ads|off|status|<domain,domain>]  # block ad/tracker/session-replay domains at launch

  pbc trace list
  pbc trace latest

  pbc cinematic doctor [--json]  # BETA
  pbc cinematic example [path]
  pbc cinematic run <script.json> [--tab active|<url-or-title>] [--output <video.mp4>] [--output-dir <dir>] [--port 9222] [--json]
  pbc cinematic stitch <video.mp4> <voiceover.wav|mp3> [--output <video-with-voiceover.mp4>] [--json]

  pbc pw <playwright-cli args...>

Environment overrides:
  PBC_CHROME_EXE
  PBC_DATA_ROOT
  PBC_USER_DATA_DIR
  PBC_BACKUP_ROOT
  PBC_CDP_PORT
  PBC_CDP_TIMEOUT_MS
  PBC_OPEN_TIMEOUT_MS
  PBC_LAUNCH_TIMEOUT_MS
  PBC_PWCLI_SESSION
  PBC_GITHUB_REPO
  PBC_SKIP_UPDATE_CHECK

Defaults:
  chromeExe:   ${CHROME_EXE}
  dataRoot:    ${DATA_ROOT}
  userDataDir: ${USER_DATA_DIR}
  backupRoot:  ${BACKUP_ROOT}
`.trim();
  console.log(txt);
  exit(exitCode);
}

function stripOuterQuotes(value) {
  if (typeof value !== "string") return value;
  let result = value;
  while (result.length >= 2 && result.startsWith('"') && result.endsWith('"')) {
    result = result.slice(1, -1);
  }
  return result;
}

function readArg(flag, argv) {
  const idx = argv.indexOf(flag);
  if (idx === -1) return null;
  const value = argv[idx + 1];
  if (!value || value.startsWith("-")) return null;
  return stripOuterQuotes(value);
}

function hasFlag(flag, argv) {
  return argv.includes(flag);
}

function readTextInput(argv, fileFlag, base64Flag, label) {
  const file = readArg(fileFlag, argv);
  const encoded = readArg(base64Flag, argv);
  if (file && encoded) throw new Error(`Use either ${fileFlag} or ${base64Flag}, not both.`);
  if (file) return fs.readFileSync(path.resolve(file), "utf8");
  if (encoded) return Buffer.from(encoded, "base64").toString("utf8");
  throw new Error(`${label} is required. Use ${fileFlag} or ${base64Flag} to avoid shell quoting issues.`);
}

function positionalArgs(argv) {
  const result = [];
  for (let i = 0; i < argv.length; i += 1) {
    const value = argv[i];
    if (value === "--port" || value === "--frame" || value === "--keep" || value === "--match" || value === "--tab" || value === "--trace-dir" || value === "--file" || value === "--base64" || value === "--keys-file" || value === "--keys-base64" || value === "--pattern-file" || value === "--pattern-base64" || value === "--timeout" || value === "--delay-ms" || value === "--hold-ms" || value === "--until-gone" || value === "--until-visible" || value === "--until-text" || value === "--timeout-ms" || value === "--regex" || value === "--scale" || value === "--paper-width" || value === "--paper-height" || value === "--pages" || value === "--output" || value === "--output-dir") {
      i += 1;
      continue;
    }
    if (value === "--json" || value === "--full-page" || value === "--all" || value === "--reuse" || value === "--trace" || value === "--enabled" || value === "--chunks" || value === "--clear" || value === "--include-values") {
      continue;
    }
    if (String(value || "").startsWith("--")) {
      continue;
    }
    result.push(stripOuterQuotes(value));
  }
  return result;
}

function readOption(flag, argv, defaultValue = null) {
  const value = readArg(flag, argv);
  return value == null ? defaultValue : value;
}

function formatStatus(ok, label, detail) {
  return `[${ok ? "OK" : "WARN"}] ${label}: ${detail}`;
}

function formatInfo(label, detail) {
  return `[INFO] ${label}: ${detail}`;
}

function findCommand(command) {
  const result = spawnSync("where.exe", [command], {
    encoding: "utf8",
    windowsHide: true,
  });
  if ((result.status ?? 1) !== 0) return [];
  return String(result.stdout || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function commandDirectories(hits) {
  const seen = new Set();
  const directories = [];
  for (const hit of hits) {
    const directory = path.dirname(hit);
    const key = directory.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    directories.push(directory);
  }
  return directories;
}

function getProfileLockFiles(userDataDir) {
  const names = ["SingletonLock", "SingletonCookie", "SingletonSocket"];
  return names.filter((name) => fs.existsSync(path.join(userDataDir, name)));
}

function chromeChannels() {
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  const programFiles = process.env.PROGRAMFILES || "C:\\Program Files";
  const programFilesX86 = process.env["PROGRAMFILES(X86)"] || "C:\\Program Files (x86)";
  return [
    {
      id: "stable",
      label: "Google Chrome Stable",
      exeCandidates: [
        path.join(programFiles, "Google", "Chrome", "Application", "chrome.exe"),
        path.join(programFilesX86, "Google", "Chrome", "Application", "chrome.exe"),
        path.join(localAppData, "Google", "Chrome", "Application", "chrome.exe"),
      ],
      userDataDir: path.join(localAppData, "Google", "Chrome", "User Data"),
    },
    {
      id: "beta",
      label: "Google Chrome Beta",
      exeCandidates: [
        path.join(programFiles, "Google", "Chrome Beta", "Application", "chrome.exe"),
        path.join(programFilesX86, "Google", "Chrome Beta", "Application", "chrome.exe"),
        path.join(localAppData, "Google", "Chrome Beta", "Application", "chrome.exe"),
      ],
      userDataDir: path.join(localAppData, "Google", "Chrome Beta", "User Data"),
    },
    {
      id: "dev",
      label: "Google Chrome Dev",
      exeCandidates: [
        path.join(programFiles, "Google", "Chrome Dev", "Application", "chrome.exe"),
        path.join(programFilesX86, "Google", "Chrome Dev", "Application", "chrome.exe"),
        path.join(localAppData, "Google", "Chrome Dev", "Application", "chrome.exe"),
      ],
      userDataDir: path.join(localAppData, "Google", "Chrome Dev", "User Data"),
    },
    {
      id: "canary",
      label: "Google Chrome Canary",
      exeCandidates: [
        path.join(localAppData, "Google", "Chrome SxS", "Application", "chrome.exe"),
        path.join(programFiles, "Google", "Chrome SxS", "Application", "chrome.exe"),
      ],
      userDataDir: path.join(localAppData, "Google", "Chrome SxS", "User Data"),
    },
  ].map((channel) => ({
    ...channel,
    exe: channel.exeCandidates.find((candidate) => fs.existsSync(candidate)) || channel.exeCandidates[0],
    installed: channel.exeCandidates.some((candidate) => fs.existsSync(candidate)) || fs.existsSync(channel.userDataDir),
    hasProfile: fs.existsSync(channel.userDataDir),
  }));
}

function resolveProfileSource(value) {
  const raw = String(value || "").trim();
  if (!raw) return null;
  if (/^empty$/i.test(raw)) return { mode: "empty" };
  const channel = chromeChannels().find((candidate) => candidate.id === raw.toLowerCase());
  if (channel) return { mode: "clone", ...channel };
  return { mode: "clone", id: "custom", label: "Custom Chrome profile", userDataDir: path.resolve(raw), hasProfile: fs.existsSync(path.resolve(raw)) };
}

async function promptProfileSource(candidates) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) return null;
  const choices = candidates.filter((candidate) => candidate.hasProfile);
  const lines = [
    "[pbc] No persistent profile exists at the default Codex profile path:",
    `      ${USER_DATA_DIR}`,
    "[pbc] Choose a Chrome profile to clone, or create an empty profile:",
    ...choices.map((candidate, index) => `  ${index + 1}. ${candidate.label} (${candidate.userDataDir})`),
    `  ${choices.length + 1}. Empty new profile`,
    "",
  ];
  console.log(lines.join("\n"));

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await rl.question(`Select 1-${choices.length + 1}: `);
    const index = Number(answer);
    if (!Number.isInteger(index) || index < 1 || index > choices.length + 1) {
      throw new Error("Invalid profile selection.");
    }
    if (index === choices.length + 1) return { mode: "empty" };
    return { mode: "clone", ...choices[index - 1] };
  } finally {
    rl.close();
  }
}

function chromeProcessRunning() {
  const result = spawnSync("tasklist.exe", ["/FI", "IMAGENAME eq chrome.exe"], {
    encoding: "utf8",
    windowsHide: true,
  });
  if ((result.status ?? 1) !== 0) return false;
  return /chrome\.exe/i.test(String(result.stdout || ""));
}

function shouldCopyProfileEntry(source) {
  const name = path.basename(source).toLowerCase();
  if (name.startsWith("singleton")) return false;
  if (["crashpad", "shadercache", "grshadercache", "pnacltranslationcache", "swreporter"].includes(name)) return false;
  return true;
}

async function ensureDefaultProfile(argv) {
  if (fs.existsSync(USER_DATA_DIR)) return;

  if (!USER_DATA_DIR_IS_DEFAULT) {
    fs.mkdirSync(USER_DATA_DIR, { recursive: true });
    return;
  }

  if (hasFlag("--no-profile-clone", argv)) {
    fs.mkdirSync(USER_DATA_DIR, { recursive: true });
    console.log(`[pbc] Created empty persistent profile: ${USER_DATA_DIR}`);
    return;
  }

  const explicitSource = readArg("--profile-source", argv);
  let source = explicitSource ? resolveProfileSource(explicitSource) : null;
  if (!source) source = await promptProfileSource(chromeChannels());

  if (!source) {
    const available = chromeChannels()
      .filter((channel) => channel.hasProfile)
      .map((channel) => `${channel.id}=${channel.userDataDir}`)
      .join("; ");
    throw new Error(
      [
        `Persistent profile is missing: ${USER_DATA_DIR}`,
        "Run again with --profile-source stable|beta|dev|canary|empty|<path>, or run from an interactive terminal to choose.",
        available ? `Detected profiles: ${available}` : "No existing Chrome user-data directories were detected.",
      ].join("\n")
    );
  }

  if (source.mode === "empty") {
    fs.mkdirSync(USER_DATA_DIR, { recursive: true });
    console.log(`[pbc] Created empty persistent profile: ${USER_DATA_DIR}`);
    return;
  }

  if (!source.hasProfile || !fs.existsSync(source.userDataDir)) {
    throw new Error(`Chrome profile source not found: ${source.userDataDir}`);
  }

  if (chromeProcessRunning()) {
    throw new Error(`Close Chrome before cloning a profile from ${source.userDataDir}`);
  }

  fs.mkdirSync(path.dirname(USER_DATA_DIR), { recursive: true });
  console.log(`[pbc] Cloning ${source.label} profile into ${USER_DATA_DIR}`);
  fs.cpSync(source.userDataDir, USER_DATA_DIR, {
    recursive: true,
    filter: shouldCopyProfileEntry,
  });
}

async function isCdpUp(port) {
  return new Promise((resolve) => {
    const req = http.request(
      { method: "GET", host: "127.0.0.1", port, path: "/json/version", timeout: 700 },
      (res) => {
        res.resume();
        resolve(res.statusCode === 200);
      }
    );
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
    req.on("error", () => resolve(false));
    req.end();
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeTargetUrl(value) {
  try {
    const url = new URL(value);
    url.hash = "";
    if (url.pathname !== "/" && url.pathname.endsWith("/")) {
      url.pathname = url.pathname.replace(/\/+$/, "");
    }
    return url.toString();
  } catch {
    return String(value || "").trim();
  }
}

function isChromeSystemUrl(value) {
  const url = String(value || "").toLowerCase();
  return (
    url.startsWith("chrome://") ||
    url.startsWith("devtools://") ||
    url.startsWith("edge://") ||
    url.startsWith("chrome-extension://")
  );
}

function targetMatchesOpenUrl(target, requestedUrl) {
  const targetUrl = String(target?.url || "");
  if (!targetUrl) return false;
  if (normalizeTargetUrl(targetUrl) === normalizeTargetUrl(requestedUrl)) return true;
  return !isChromeSystemUrl(targetUrl);
}

async function fetchCdpPageTargets(port) {
  const response = await fetch(`http://127.0.0.1:${port}/json/list`);
  if (!response.ok) return [];
  const targets = await response.json();
  return targets.filter((target) => target.type === "page");
}

// Chrome 111+ requires PUT for /json/new; older builds accept GET. Try both.
async function createCdpPageTarget(port, url) {
  const wanted = encodeURIComponent(url || "about:blank");
  for (const method of ["PUT", "GET"]) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/new?${wanted}`, {
        method,
        signal: AbortSignal.timeout(4000),
      });
      if (response.ok) return await response.json();
    } catch {
      // Try the next method, then give up and let the caller report.
    }
  }
  return null;
}

function describeOpenFailure(result, port, timeoutMs) {
  const elapsed = Math.round(result?.elapsedMs ?? timeoutMs);
  const base = `Could not open a usable page target at http://127.0.0.1:${port} after ${elapsed}ms`;
  if (result?.reason === "no-page-targets") {
    return `${base}: CDP is up but exposes zero page targets, which means a background or wedged Chrome is holding the profile and the launcher could not add a tab. Recover with \`pbc sac\`, close any leftover Chrome for this profile, then retry \`pbc open <url>\`.`;
  }
  if (result?.reason === "cdp-never-came-up") {
    return `${base}: CDP never became reachable (waited up to ${timeoutMs}ms). Check that Chrome can launch and that the profile is not locked by another instance.`;
  }
  return `${base}: ${result?.pageTargets ?? 0} page target(s) present but none matched the requested URL.`;
}

// Polls until CDP exposes a page target matching the requested URL.
// Returns { ok, reason, elapsedMs, recovered, pageTargets } so callers can
// report *why* the wait failed instead of a generic timeout.
async function waitForOpenReady(port, requestedUrl, timeoutMs = 120000) {
  const started = Date.now();
  let cdpEverUp = false;
  let zeroPageSince = null;
  let recoveryAttempted = false;
  let recovered = false;
  let lastPageCount = 0;

  while (Date.now() - started < timeoutMs) {
    let up = false;
    let pageCount = 0;
    try {
      up = await isCdpUp(port);
      if (up) {
        cdpEverUp = true;
        const pages = await fetchCdpPageTargets(port);
        pageCount = pages.length;
        lastPageCount = pageCount;
        if (pages.some((target) => targetMatchesOpenUrl(target, requestedUrl))) {
          return { ok: true, reason: "matched", elapsedMs: Date.now() - started, recovered, pageTargets: pageCount };
        }
      }
    } catch {
      // Chrome can accept the version request before the target list is ready.
    }

    // CDP answering with zero page targets for >2s means the launched browser
    // never produced a tab. Recover by creating one over the CDP HTTP endpoint
    // instead of burning the whole timeout, then fail fast with a real reason.
    if (up && pageCount === 0) {
      if (zeroPageSince === null) zeroPageSince = Date.now();
      const zeroFor = Date.now() - zeroPageSince;
      if (!recoveryAttempted && zeroFor >= 2000) {
        recoveryAttempted = true;
        const created = await createCdpPageTarget(port, requestedUrl);
        if (created) {
          console.error(`[pbc] CDP was up with no page targets; created one directly (${created.id || "new tab"}).`);
          recovered = true;
          const pages = await fetchCdpPageTargets(port).catch(() => []);
          lastPageCount = pages.length;
          if (pages.length) {
            return { ok: true, reason: "recovered", elapsedMs: Date.now() - started, recovered, pageTargets: pages.length };
          }
        }
      }
      if (recoveryAttempted && zeroFor >= 6000) {
        return { ok: false, reason: "no-page-targets", elapsedMs: Date.now() - started, recovered, pageTargets: 0 };
      }
    } else {
      zeroPageSince = null;
    }

    await sleep(500);
  }
  return {
    ok: false,
    reason: cdpEverUp ? "no-matching-target" : "cdp-never-came-up",
    elapsedMs: Date.now() - started,
    recovered,
    pageTargets: lastPageCount,
  };
}

function runPwsh(ps1, args = []) {
  const script = resolveScriptPath(ps1);
  const timeout = Number(process.env.PBC_LAUNCH_TIMEOUT_MS || 120000);
  const result = spawnSync(
    "powershell",
    ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, ...args],
    { stdio: "inherit", cwd: ROOT, timeout, killSignal: "SIGKILL" }
  );
  if (result.error && result.error.code === "ETIMEDOUT") {
    console.error(`[pbc] Launcher ${path.basename(script)} exceeded ${timeout}ms and was killed. Set PBC_LAUNCH_TIMEOUT_MS to raise the limit.`);
    return 2;
  }
  if (result.error) {
    console.error(`[pbc] Failed to run ${path.basename(script)}: ${result.error.message}`);
    return 2;
  }
  return result.status ?? 1;
}

// Early warning for the renderer bloat that precedes a CDP wedge: once one renderer
// passes a few GB its main thread stops answering CDP, and by upstream design that single
// tab then blocks Playwright's connectOverCDP for the WHOLE browser
// (playwright issues #42730 / #42882). Better to know before it happens.
function listOversizedRenderers(profilePath, thresholdGb = 2) {
  if (process.platform !== "win32" || !profilePath) return [];
  const fsMod = require("node:fs");
  const osMod = require("node:os");
  const pathMod = require("node:path");
  const tmp = pathMod.join(osMod.tmpdir(), `pbc-doctor-mem-${process.pid}.ps1`);
  const script = [
    `$threshold = ${thresholdGb} * 1GB`,
    `$marker = '${profilePath}'`,
    `$procs = Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -match [regex]::Escape($marker) -and $_.CommandLine -match '--type=renderer' -and $_.WorkingSetSize -gt $threshold }`,
    `$procs | ForEach-Object { "$($_.ProcessId) $([math]::Round($_.WorkingSetSize/1MB,0))" }`,
  ].join("\r\n");
  try {
    fsMod.writeFileSync(tmp, script, "utf8");
    const { execSync } = require("node:child_process");
    const out = execSync(`powershell -NoProfile -ExecutionPolicy Bypass -File "${tmp}"`, {
      encoding: "utf8",
      windowsHide: true,
      timeout: 15000,
    });
    return out
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [pid, wsMb] = line.split(/\s+/);
        return { pid, wsMb: Number(wsMb) || 0 };
      });
  } catch {
    return [];
  } finally {
    try { fsMod.unlinkSync(tmp); } catch {}
  }
}

// Memory-heavy third parties: ad networks, trackers and session-replay recorders. Session
// replay buffers every DOM mutation for hours, which is a large part of why a long-lived SPA
// tab can grow to many GB (see the bloat that preceded the CDP wedges). Blocking them at the
// resolver means the frames and scripts never load at all, which is cheaper than cleaning up.
const AD_BLOCK_DOMAINS = [
  "cdn.mxpnl.com",
  "api-js.mixpanel.com",
  "mxpnl.com",
  "mixpanel.com",
  "fullstory.com",
  "hotjar.com",
  "hotjar.io",
  "mouseflow.com",
  "smartlook.com",
  "logrocket.com",
  "lr-ingest.io",
  "clarity.ms",
  "doubleclick.net",
  "googlesyndication.com",
  "googleadservices.com",
  "adservice.google.com",
  "amazon-adsystem.com",
  "criteo.com",
  "criteo.net",
  "taboola.com",
  "outbrain.com",
  "scorecardresearch.com",
  "quantserve.com",
  "adsrvr.org",
  "pubmatic.com",
  "rubiconproject.com",
];

function resolveBlockDomains() {
  const raw = String(BLOCK_DOMAINS || "").trim();
  if (!raw || /^(0|off|none|false|no)$/i.test(raw)) return [];
  if (/^(1|on|true|yes|ads|default)$/i.test(raw)) return AD_BLOCK_DOMAINS;
  return raw
    .split(/[,\s]+/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function buildBlockFlag(domains = resolveBlockDomains()) {
  if (!domains.length) return "";
  // Both the apex and a wildcard rule: Chrome's MAP matches the exact host only, so
  // "MAP doubleclick.net ~NOTFOUND" alone leaves ad.doubleclick.net resolving.
  const rules = domains
    .flatMap((domain) => [`MAP ${domain} ~NOTFOUND`, `MAP *.${domain} ~NOTFOUND`])
    .join(",");
  // Quoted so the launcher passes the whole rule list as one argument.
  return `--host-resolver-rules="${rules}"`;
}

function chromeFlags() {
  const base = String(process.env.PBC_CHROME_FLAGS || "");
  if (/host-resolver-rules/i.test(base)) return base;
  return [base, buildBlockFlag()].filter(Boolean).join(" ");
}

function currentVersion() {
  if (PBC_VERSION && PBC_VERSION !== "0.0.0") {
    return PBC_VERSION;
  }
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
    return String(pkg.version || "0.0.0");
  } catch {
    return "0.0.0";
  }
}

async function maybePrintUpdateNotice() {
  if (process.env.PBC_SKIP_UPDATE_CHECK) return;
  try {
    const info = await checkForUpdate({ repoFullName: SELF_REPO, currentVersion: currentVersion() });
    if (info.updateAvailable) {
      console.log(`[pbc] Update available: v${info.currentVersion} -> v${info.latestVersion}`);
      console.log(`[pbc] Run \`pbc update\` to install the latest release.`);
    }
  } catch {
    // Non-blocking by design.
  }
}

async function updateSelf(checkOnly = false) {
  const info = await checkForUpdate({ repoFullName: SELF_REPO, currentVersion: currentVersion() });
  console.log(`[pbc] Current version: v${info.currentVersion}`);
  console.log(`[pbc] Latest release:  ${info.latestTag || `v${info.latestVersion}`}`);
  if (!info.releaseUrl) {
    console.log("[pbc] Could not determine the latest release URL.");
  } else {
    console.log(`[pbc] Release URL:     ${info.releaseUrl}`);
  }

  if (!info.updateAvailable) {
    console.log("[pbc] Already up to date.");
    return 0;
  }

  if (checkOnly) {
    console.log("[pbc] Update available, but no changes were made because --check-only was set.");
    return 0;
  }

  const gitResult = spawnSync("git", ["rev-parse", "--is-inside-work-tree"], {
    cwd: ROOT,
    encoding: "utf8",
    windowsHide: true,
  });
  if ((gitResult.status ?? 1) !== 0) {
    console.log("[pbc] This install is not a git checkout. Use the release asset or rerun the installer in a cloned repo.");
    return 1;
  }

  console.log("[pbc] Pulling the latest tagged release into this checkout...");
  const status = await installRepo({ repoDir: ROOT });
  if (status !== 0) {
    console.log(`[pbc] Update failed with exit code ${status}.`);
    return status;
  }

  console.log("[pbc] Update complete.");
  return 0;
}

function isSeaRuntime() {
  return Boolean(seaApi && typeof seaApi.isSea === "function" && seaApi.isSea());
}

function resolveScriptPath(ps1) {
  if (!isSeaRuntime()) {
    return path.join(ROOT, ps1);
  }

  const tempRoot = path.join(os.tmpdir(), "persistent-browser-cli-sea");
  fs.mkdirSync(tempRoot, { recursive: true });
  const targetPath = path.join(tempRoot, ps1);
  if (!fs.existsSync(targetPath)) {
    const asset = seaApi.getAsset(ps1);
    if (!asset) {
      throw new Error(`Embedded SEA asset not found: ${ps1}`);
    }
    fs.writeFileSync(targetPath, Buffer.from(asset));
  }
  return targetPath;
}

function runPlaywrightCli(args) {
  const localPwCli = path.join(ROOT, "node_modules", "@playwright", "cli", "playwright-cli.js");
  const hasLocal = fs.existsSync(localPwCli);
  const hasSession = args.some((a) => a === "-s" || String(a).startsWith("-s=") || a === "--session" || String(a).startsWith("--session="));

  const sub = args[0];
  if (sub === "open") {
    const hasBrowser = args.some((a) => a === "--browser" || String(a).startsWith("--browser="));
    const hasHeaded = args.includes("--headed");
    if (!hasBrowser) args = [...args, "--browser", "chrome"];
    if (!hasHeaded) args = [...args, "--headed"];
  }

  const runArgs = hasSession ? args : [`-s=${DEFAULT_PWCLI_SESSION}`, ...args];
  let result;
  if (hasLocal) {
    result = spawnSync(process.execPath, [localPwCli, ...runArgs], { stdio: "inherit", cwd: ROOT });
  } else {
    result = spawnSync(process.platform === "win32" ? "npx.cmd" : "npx", ["--yes", "--package", "@playwright/cli", "playwright-cli", ...runArgs], {
      stdio: "inherit",
      cwd: ROOT,
    });
  }
  if (result.error) {
    console.error("[pbc] Failed to run Playwright CLI:", result.error.message || result.error);
  }
  return result.status ?? 1;
}

function printJson(value) {
  console.log(JSON.stringify(value, null, 2));
}

function renderSnapshot(info) {
  console.log(`[pbc] Tab: [${info.tab.id}] ${info.tab.url}`);
  console.log(`[pbc] Frame: ${info.frame.name || "(no name)"} | ${info.frame.url}`);
  if (!info.items.length) {
    console.log("[pbc] No visible interactive elements found.");
    return;
  }

  for (const item of info.items) {
    const bits = [
      `[${item.ref}]`,
      item.tag,
      item.type ? `type=${item.type}` : null,
      item.role ? `role=${item.role}` : null,
      item.disabled ? "disabled" : null,
      item.clickability === "intercepted" ? `intercepted-by=${JSON.stringify(item.interceptedBy)}` : null,
      item.clickability === "offscreen" ? "offscreen" : null,
      item.name ? `name=${item.name}` : null,
      item.id ? `id=${item.id}` : null,
      item.label ? `label=${JSON.stringify(item.label)}` : null,
      item.value && item.tag !== "button" ? `value=${JSON.stringify(item.value)}` : null,
    ].filter(Boolean);
    console.log(bits.join(" | "));
  }
}

function defaultScreenshotPath() {
  const outDir = path.join(ROOT, "output");
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  return path.join(outDir, `pbc-screenshot-${stamp}.png`);
}

function defaultPdfPath() {
  const outDir = path.join(ROOT, "output");
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  return path.join(outDir, `pbc-${stamp}.pdf`);
}

function traceRoot() {
  return path.join(ROOT, "output", "pbc-traces");
}

function safeName(value) {
  return String(value || "trace")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "trace";
}

function makeTraceDir(commandName, argv) {
  const explicit = readArg("--trace-dir", argv);
  if (explicit) {
    const dir = path.resolve(explicit);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  fs.mkdirSync(traceRoot(), { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const base = path.join(traceRoot(), `${stamp}-${safeName(commandName)}`);
  let dir = base;
  let suffix = 1;
  while (fs.existsSync(dir)) {
    dir = `${base}-${suffix}`;
    suffix += 1;
  }
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function errorInfo(error) {
  if (!error) return null;
  return {
    name: error.name || "Error",
    message: error.message || String(error),
    stack: error.stack || "",
  };
}

async function captureTraceState(port, token, frame, dir, phase, options = {}) {
  const state = { phase, capturedAt: new Date().toISOString(), errors: [] };
  const screenshotPath = path.join(dir, `${phase}.png`);
  const includeSnapshot = options.includeSnapshot !== false;

  try {
    const screenshot = await screenshotTab(port, token, screenshotPath, { fullPage: true });
    state.screenshot = screenshot.path;
    state.url = screenshot.url;
  } catch (error) {
    state.errors.push({ step: "screenshot", ...errorInfo(error) });
  }

  if (includeSnapshot) {
    try {
      const snapshot = await snapshotTab(port, token, { frame });
      state.snapshot = snapshot;
      fs.writeFileSync(path.join(dir, `${phase}-snapshot.json`), JSON.stringify(snapshot, null, 2));
    } catch (error) {
      state.errors.push({ step: "snapshot", ...errorInfo(error) });
    }
  }

  try {
    const text = await textTab(port, token, { frame });
    state.text = { tab: text.tab, frame: text.frame, length: text.text.length };
    fs.writeFileSync(path.join(dir, `${phase}-text.txt`), text.text);
  } catch (error) {
    state.errors.push({ step: "text", ...errorInfo(error) });
  }

  return state;
}

async function runWithTrace(options, action) {
  const { enabled, port, token, frame, commandName, argv } = options;
  if (!enabled) return await action();

  const dir = makeTraceDir(commandName, argv);
  const trace = {
    command: commandName,
    argv,
    port,
    token,
    frame: frame || null,
    startedAt: new Date().toISOString(),
    traceDir: dir,
    before: null,
    after: null,
    result: null,
    error: null,
  };

  try {
    trace.before = await captureTraceState(port, token, frame, dir, "before", { includeSnapshot: false });
    const result = await action();
    trace.result = result;
    trace.after = await captureTraceState(port, token, frame, dir, "after");
    return result;
  } catch (error) {
    trace.error = errorInfo(error);
    trace.after = await captureTraceState(port, token, frame, dir, "after-error");
    throw error;
  } finally {
    trace.finishedAt = new Date().toISOString();
    fs.writeFileSync(path.join(dir, "trace.json"), JSON.stringify(trace, null, 2));
    console.log(`[pbc] Trace saved: ${dir}`);
  }
}

function listTraceDirs() {
  if (!fs.existsSync(traceRoot())) return [];
  return fs.readdirSync(traceRoot(), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const fullPath = path.join(traceRoot(), entry.name);
      const stat = fs.statSync(fullPath);
      return { name: entry.name, path: fullPath, mtimeMs: stat.mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.length === 0) usage(0);
  if (argv[0] === "-h" || argv[0] === "-help" || argv[0] === "--help") usage(0);

  await maybePrintUpdateNotice();

  const cmd = argv[0];

  if (cmd === "open") {
    const url = argv[1] && !argv[1].startsWith("-") ? stripOuterQuotes(argv[1]) : "https://example.com";
    const port = Number(readArg("--port", argv) || DEFAULT_CDP_PORT);
    const reuse = hasFlag("--reuse", argv);
    const match = readArg("--match", argv);
    const tab = readArg("--tab", argv);
    await ensureDefaultProfile(argv);
    const up = await isCdpUp(port);
    if (up) {
      try {
        const reused = await reuseOrOpenTab(port, url, {
          match,
          token: tab,
          reuseActive: reuse,
        });
        if (reused) {
          console.log(`[pbc] ${reused.mode === "exact" ? "Focused existing tab" : "Reused tab"} [${reused.id}] ${reused.url}`);
          exit(0);
        }
      } catch (error) {
        if (error instanceof CliExit) throw error;
        // CDP answered the version probe but the browser target is unusable
        // (wedged renderer, stale debug endpoint, crashed browser process).
        // Fall through to a fresh launch instead of crashing, and let
        // waitForOpenReady report a precise reason if that cannot help.
        const reason = String((error && error.message) || error).split("\n")[0];
        console.error(`[pbc] CDP at port ${port} is reachable but not usable (${reason}); attempting a fresh launch.`);
      }
    }

    const launchStatus = runPwsh("open_persistent_chrome.ps1", [
      "-Url",
      url,
      "-RemoteDebuggingPort",
      String(port),
      "-ChromeExe",
      CHROME_EXE,
      "-ChromeFlags",
      chromeFlags(),
      "-UserDataDir",
      USER_DATA_DIR,
    ]);
    if (launchStatus !== 0) exit(launchStatus);

    const openTimeoutMs = Number(process.env.PBC_OPEN_TIMEOUT_MS || 120000);
    const ready = await waitForOpenReady(port, url, openTimeoutMs);
    if (!ready.ok) {
      console.error(`[pbc] ${describeOpenFailure(ready, port, openTimeoutMs)}`);
      exit(2);
    }

    console.log(`CDP: UP (http://127.0.0.1:${port})`);
    exit(0);
  }

  if (cmd === "profile") {
    const sub = argv[1];
    const name = argv[3];
    if (sub !== "clone" || !hasFlag("--clean", argv) || !name || name.startsWith("-")) {
      console.log("Usage: pbc profile clone --clean <name> [--open <url>] [--port 9224]");
      exit(1);
    }
    if (!/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(name)) {
      throw new Error("Profile name may contain only letters, numbers, underscores, and hyphens.");
    }
    const profileDir = path.join(DATA_ROOT, "profiles", "isolated", name);
    fs.mkdirSync(profileDir, { recursive: true });
    const url = readArg("--open", argv);
    const port = Number(readArg("--port", argv) || 9224);
    if (!url) {
      printJson({ profile: profileDir, clean: true, port, next: `pbc profile clone --clean ${name} --open https://example.com --port ${port}` });
      exit(0);
    }
    if (await isCdpUp(port)) throw new Error(`CDP port ${port} is already in use; choose a different --port.`);
    const launchStatus = runPwsh("open_persistent_chrome.ps1", ["-Url", url, "-RemoteDebuggingPort", String(port), "-ChromeExe", CHROME_EXE, "-UserDataDir", profileDir, "-ChromeFlags", chromeFlags()]);
    if (launchStatus !== 0) exit(launchStatus);
    const openTimeoutMs = Number(process.env.PBC_OPEN_TIMEOUT_MS || 120000);
    const ready = await waitForOpenReady(port, url, openTimeoutMs);
    if (!ready.ok) throw new Error(describeOpenFailure(ready, port, openTimeoutMs));
    printJson({ profile: profileDir, clean: true, port, url, cdp: `http://127.0.0.1:${port}` });
    exit(0);
  }

  if (cmd === "cdp") {
    const port = Number(readArg("--port", argv) || DEFAULT_CDP_PORT);
    const up = await isCdpUp(port);
    if (up) {
      console.log(`CDP: UP (http://127.0.0.1:${port})`);
      exit(0);
    }
    console.log(`CDP: DOWN (http://127.0.0.1:${port})`);
    exit(2);
  }

  if (cmd === "doctor") {
    const port = Number(readArg("--port", argv) || DEFAULT_CDP_PORT);
    const lines = [];
    let hardFailures = 0;

    const chromeExists = fs.existsSync(CHROME_EXE);
    lines.push(formatStatus(chromeExists, "chrome executable", chromeExists ? CHROME_EXE : `${CHROME_EXE} (not found)`));
    if (!chromeExists) hardFailures += 1;

    const profileExists = fs.existsSync(USER_DATA_DIR);
    lines.push(
      formatStatus(
        profileExists,
        "user data dir",
        profileExists ? USER_DATA_DIR : `${USER_DATA_DIR} (will be created on first launch)`
      )
    );

    const backupExists = fs.existsSync(BACKUP_ROOT);
    lines.push(
      formatStatus(
        backupExists,
        "backup root",
        backupExists ? BACKUP_ROOT : `${BACKUP_ROOT} (missing until first backup)`
      )
    );

    const cdpUp = await isCdpUp(port);
    lines.push(formatStatus(cdpUp, "cdp endpoint", `http://127.0.0.1:${port} ${cdpUp ? "is reachable" : "is down"}`));

    if (cdpUp) {
      try {
        const tabs = await listTabs(port, { includeInternal: true });
        lines.push(formatInfo("open tabs", `${tabs.length} (enumerated over CDP, same path as commands)`));
      } catch (error) {
        lines.push(formatStatus(false, "open tabs", `CDP connect/enumerate failed: ${error.message || String(error)}`));
      }
    }

    const lockFiles = getProfileLockFiles(USER_DATA_DIR);
    if (cdpUp) {
      lines.push(formatStatus(true, "profile ownership", `profile is attached to the active CDP browser on port ${port}`));
    } else if (lockFiles.length) {
      lines.push(formatStatus(true, "profile ownership", `profile lock files are present: ${lockFiles.join(", ")}`));
    } else {
      lines.push(formatStatus(false, "profile ownership", "could not confirm active use; CDP is down and no profile lock files were found"));
    }

    const fatRenderers = listOversizedRenderers(USER_DATA_DIR, 2);
    lines.push(
      fatRenderers.length
        ? formatStatus(
            false,
            "renderer memory",
            `${fatRenderers.length} renderer(s) over 2 GB (${fatRenderers.map((r) => `pid ${r.pid} ${r.wsMb}MB`).join(", ")}) - these stop answering CDP and then block every Playwright-backed command browser-wide; close those tabs (pbc tab unstick <id>) or run pbc tab heal`
          )
        : formatStatus(true, "renderer memory", "no renderer over 2 GB")
    );

    const pbcHits = findCommand("pbc");
    const pbcCliHits = findCommand("pbc-cli");
    const fullHits = findCommand("persistent-browser-cli");
    lines.push(formatStatus(pbcHits.length > 0, "command shim pbc", pbcHits[0] || "not found in PATH"));
    lines.push(formatStatus(pbcCliHits.length > 0, "command shim pbc-cli", pbcCliHits[0] || "not found in PATH"));
    lines.push(formatStatus(fullHits.length > 0, "command shim persistent-browser-cli", fullHits[0] || "not found in PATH"));
    const pbcDirectories = commandDirectories(pbcHits);
    if (pbcDirectories.length > 1) {
      lines.push(
        formatStatus(
          false,
          "command shim precedence",
          `multiple PBC installations are on PATH; the first directory wins: ${pbcDirectories.join(" -> ")}. Re-run setup.exe --link-global or install.ps1 -LinkGlobal to remove stale managed shims and put the active npm prefix first`
        )
      );
    } else if (pbcDirectories.length === 1) {
      lines.push(formatStatus(true, "command shim precedence", `single PBC shim directory: ${pbcDirectories[0]}`));
    }
    lines.push(formatInfo("powershell alias note", "`cli` collides with Clear-Item, so use `pbc` or `pbc-cli`"));

    console.log("persistent-browser-cli doctor");
    console.log(`Defaults: port=${port} | session=${DEFAULT_PWCLI_SESSION}`);
    for (const line of lines) console.log(line);
    exit(hardFailures ? 1 : 0);
  }

  if (cmd === "saveandclose" || cmd === "sac") {
    const port = Number(readArg("--port", argv) || DEFAULT_CDP_PORT);
    const up = await isCdpUp(port);
    if (!up) {
      console.log(`CDP: DOWN (http://127.0.0.1:${port})`);
      return 2;
    }

    const result = await saveAndCloseBrowser(port);
    if (result.closedTabs.length) {
      console.log(`[pbc] Closed ${result.closedTabs.length} tab(s) before Browser.close.`);
    } else {
      console.log("[pbc] No tabs were open, but Browser.close was still requested.");
    }
    if (result.browserClose?.alreadyClosed) {
      console.log("[pbc] Chrome exited after the tab shutdown, so Browser.close was not needed.");
    }

    for (let i = 0; i < 20; i += 1) {
      if (!(await isCdpUp(port))) {
        console.log("[pbc] Browser closed cleanly and the persistent profile should be flushed to disk.");
        return 0;
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }

    console.log("[pbc] Browser.close was requested, but CDP still appears up. You may need to close Chrome manually.");
    return 1;
  }

  if (cmd === "backup") {
    const kill = hasFlag("--kill", argv);
    exit(runPwsh("backup_profile.ps1", [
      "-SourceDir",
      USER_DATA_DIR,
      "-BackupRoot",
      BACKUP_ROOT,
      ...(kill ? ["-KillChrome"] : []),
    ]));
  }

  if (cmd === "install") {
    if (argv.includes("-h") || argv.includes("--help")) {
      console.log("Usage: pbc install [--repo-url <url>] [--install-root <path>] [--link-global] [--clone-stable-chrome-profile]");
      exit(0);
    }
    const repoUrl = readOption("--repo-url", argv, "https://github.com/gaston1799/persistent-browser-cli.git");
    const installRoot = readOption("--install-root", argv, path.join(os.homedir(), "AppData", "Local", "persistent-browser-cli"));
    const args = [
      "-RepoUrl",
      repoUrl,
      "-InstallRoot",
      installRoot,
    ];
    if (hasFlag("--link-global", argv)) args.push("-LinkGlobal");
    if (hasFlag("--clone-stable-chrome-profile", argv)) args.push("-CloneStableChromeProfile");
    exit(runPwsh("install.ps1", args));
  }

  if (cmd === "update") {
    const checkOnly = hasFlag("--check-only", argv);
    const status = await updateSelf(checkOnly);
    exit(status);
  }

  if (cmd === "trace") {
    const sub = argv[1] || "list";
    const traces = listTraceDirs();

    if (sub === "list") {
      if (!traces.length) {
        console.log("[pbc] No traces found.");
        exit(0);
      }
      for (const trace of traces.slice(0, 20)) {
        console.log(`${trace.name} | ${trace.path}`);
      }
      exit(0);
    }

    if (sub === "latest") {
      const latest = traces[0];
      if (!latest) {
        console.log("[pbc] No traces found.");
        exit(1);
      }
      console.log(latest.path);
      exit(0);
    }

    console.log("Usage: pbc trace list | latest");
    exit(1);
  }

  if (cmd === "cinematic") {
    const sub = argv[1];
    if (sub === "doctor") {
      const result = { beta: true, ffmpeg: ffmpegAvailable(), cdpPort: Number(readArg("--port", argv) || DEFAULT_CDP_PORT) };
      if (hasFlag("--json", argv)) printJson(result);
      else console.log(`[pbc][BETA] Cinematic: FFmpeg ${result.ffmpeg ? "ready" : "not found"}; CDP port ${result.cdpPort}.`);
      exit(result.ffmpeg ? 0 : 1);
    }
    if (sub === "example") {
      const target = positionalArgs(argv.slice(2))[0] || "cinematic.example.json";
      const output = writeExample(target);
      console.log(`[pbc][BETA] Cinematic example saved: ${output}`);
      exit(0);
    }
    if (sub === "run") {
      const scriptPath = positionalArgs(argv.slice(2))[0];
      if (!scriptPath) throw new Error("Usage: pbc cinematic run <script.json> [--tab active|<url-or-title>] [--output <video.mp4>] [--output-dir <dir>] [--port 9222] [--json]");
      const port = Number(readArg("--port", argv) || DEFAULT_CDP_PORT);
      if (!(await isCdpUp(port))) {
        console.log(`CDP: DOWN (http://127.0.0.1:${port})`);
        exit(2);
      }
      if (!hasFlag("--json", argv)) console.log("[pbc][BETA] Cinematic capture may change the selected tab by executing the script's actions.");
      const result = await runCinematic({
        scriptPath,
        port,
        tab: readArg("--tab", argv),
        outputPath: readArg("--output", argv),
        outputDir: readArg("--output-dir", argv),
      });
      if (hasFlag("--json", argv)) printJson(result);
      else {
        console.log(`[pbc][BETA] Cinematic capture complete: ${result.outputPath || "frames + manifest (FFmpeg unavailable)"}`);
        console.log(`[pbc] Manifest: ${result.manifestPath}`);
        console.log(`[pbc] Narration: ${result.narrationPath}`);
      }
      exit(0);
    }
    if (sub === "stitch") {
      const args = positionalArgs(argv.slice(2));
      if (!args[0] || !args[1]) throw new Error("Usage: pbc cinematic stitch <video.mp4> <voiceover.wav|mp3> [--output <video-with-voiceover.mp4>] [--json]");
      const result = stitchVoiceover(args[0], args[1], readArg("--output", argv));
      if (hasFlag("--json", argv)) printJson({ beta: true, ...result });
      else console.log(`[pbc][BETA] Voiceover video saved: ${result.outputPath}`);
      exit(0);
    }
    throw new Error("Usage: pbc cinematic example|run|stitch|doctor (beta)");
  }

  if (cmd === "block") {
    const fsMod = require("node:fs");
    const pathMod = require("node:path");
    const configPath = pathMod.join(ROOT, "config.local.json");
    const action = String(argv[1] || "status").trim();
    if (/^(status|show|list)$/i.test(action)) {
      const domains = resolveBlockDomains();
      console.log(`[pbc] BLOCK_DOMAINS = ${BLOCK_DOMAINS || "(unset)"}`);
      console.log(`[pbc] ${domains.length} domain(s) resolved${domains.length ? `: ${domains.join(", ")}` : ""}`);
      console.log(`[pbc] launch flag: ${buildBlockFlag(domains) || "(none)"}`);
      exit(0);
    }
    let local = {};
    try { local = JSON.parse(fsMod.readFileSync(configPath, "utf8")); } catch {}
    if (/^(off|none|0|false|no)$/i.test(action)) {
      delete local.BLOCK_DOMAINS;
      fsMod.writeFileSync(configPath, `${JSON.stringify(local, null, 2)}\n`, "utf8");
      console.log("[pbc] Ad/tracker blocking disabled. Relaunch Chrome (pbc sac, then pbc open) to apply.");
      exit(0);
    }
    if (/^(ads|on|1|true|yes|default)$/i.test(action)) {
      local.BLOCK_DOMAINS = "ads";
    } else if (action.startsWith("+")) {
      // Append: keep everything already blocked and add these domains.
      const additions = action.slice(1).split(/[,\s]+/).map((entry) => entry.trim()).filter(Boolean);
      const merged = [...new Set([...resolveBlockDomains(), ...additions])];
      local.BLOCK_DOMAINS = merged.join(",");
      console.log(`[pbc] added ${additions.length} domain(s): ${additions.join(", ")}`);
      console.log(`[pbc] block list is now ${merged.length} domain(s)`);
    } else {
      local.BLOCK_DOMAINS = action;
    }
    fsMod.writeFileSync(configPath, `${JSON.stringify(local, null, 2)}\n`, "utf8");
    console.log(`[pbc] BLOCK_DOMAINS = ${local.BLOCK_DOMAINS} written to ${configPath}`);
    console.log(`[pbc] launch flag: ${buildBlockFlag() || "(none)"}`);
    console.log("[pbc] Relaunch Chrome to apply: pbc sac, then pbc open <url>");
    exit(0);
  }

  if (cmd === "net") {
    const sub = argv[1];
    const token = argv[2];
    const port = Number(readArg("--port", argv) || DEFAULT_CDP_PORT);
    if (sub !== "watch" || !token || token.startsWith("-")) {
      console.log("Usage: pbc net watch <id|match|active> [--install|--log|--clear] [--json] [--port 9222]");
      exit(1);
    }
    if (!(await isCdpUp(port))) {
      console.log(`CDP: DOWN (http://127.0.0.1:${port})`);
      exit(2);
    }
    const actions = ["--install", "--clear"].filter((flag) => hasFlag(flag, argv));
    if (actions.length > 1) throw new Error("Use only one of --install, --log, or --clear.");
    const result = await watchNetwork(port, token, actions[0] === "--install" ? "install" : actions[0] === "--clear" ? "clear" : "log");
    if (hasFlag("--json", argv)) printJson(result);
    else console.log(JSON.stringify(result, null, 2));
    exit(0);
  }

  if (cmd === "tab") {
    const sub = argv[1];
    const port = Number(readArg("--port", argv) || DEFAULT_CDP_PORT);
    if (!(await isCdpUp(port))) {
      console.log(`CDP: DOWN (http://127.0.0.1:${port})`);
      exit(2);
    }

    if (sub === "list") {
      const tabs = await listTabs(port, { includeInternal: hasFlag("--all", argv) });
      if (!tabs.length) {
        console.log("[pbc] No tabs found.");
        // CDP answered above, so zero tabs means a background/wedged Chrome is
        // holding the profile with no page targets. Hint on stderr only, so
        // stdout stays parseable for scripts.
        console.error("[pbc] Note: CDP is up but exposes no page targets. Run `pbc open <url>` to create one, or `pbc sac` to reset the browser.");
        exit(0);
      }
      for (const tabInfo of tabs) console.log(tabInfo.label);
      exit(0);
    }

    if (sub === "targets") {
      const targets = await listCdpTargets(port);
      for (const target of targets) {
        console.log(`${target.type.padEnd(10)} ${target.url || "(no url)"}${target.webSocket ? "" : " (no ws)"}`);
      }
      exit(0);
    }

    if (sub === "heal") {
      const result = await healStalledTabs(port, { thresholdGb: readArg("--threshold-gb", argv) });
      const closedOk = result.closed.filter((c) => c.closed);
      if (result.reconnect) {
        console.log(`[pbc] Reconnected after killing ${closedOk.length} oversized renderer(s) (threshold ${readArg("--threshold-gb", argv) || 2}GB).`);
        exit(0);
      }
      if (!closedOk.length) {
        console.log("[pbc] No stalled tabs to heal.");
        exit(0);
      }
      for (const c of closedOk) console.log(`[pbc] Closed stalled tab ${c.id} ${c.url.slice(0, 90)}`);
      exit(0);
    }

    if (sub === "classify") {
      const token = argv[2];
      if (!token || token.startsWith("-")) throw new Error("Usage: pbc tab classify <id|match|active> [--json] [--port 9222]");
      const result = await classifyTab(port, token);
      if (hasFlag("--json", argv)) printJson(result);
      else console.log(`${result.verdict.toUpperCase()}: ${result.reasons.join("; ") || "No known risk signatures."}\n${result.suggestedAction}`);
      exit(0);
    }

    if (sub === "state") {
      const token = argv[2];
      if (!token || token.startsWith("-")) throw new Error("Usage: pbc tab state <id|match|active> [--keys-file <regex-file>|--keys-base64 <base64-regex>] [--json] [--port 9222]");
      const keys = readArg("--keys-file", argv) || readArg("--keys-base64", argv) ? readTextInput(argv, "--keys-file", "--keys-base64", "keys pattern") : undefined;
      const result = await stateTab(port, token, { keys });
      if (hasFlag("--json", argv)) printJson(result);
      else console.log(JSON.stringify(result, null, 2));
      exit(0);
    }

    if (sub === "unhide") {
      const token = argv[2];
      if (!token || token.startsWith("-")) throw new Error("Usage: pbc tab unhide <id|match|active> [--json] [--port 9222]");
      const result = await unhideTab(port, token);
      if (hasFlag("--json", argv)) printJson(result);
      else console.log(JSON.stringify(result, null, 2));
      exit(0);
    }

    if (sub === "grep-js") {
      const token = argv[2];
      if (!token || token.startsWith("-")) throw new Error("Usage: pbc tab grep-js <id|match|active> --pattern-file <regex-file>|--pattern-base64 <base64-regex> [--chunks] [--json] [--port 9222]");
      const pattern = readTextInput(argv, "--pattern-file", "--pattern-base64", "pattern").trim();
      const result = await grepJsTab(port, token, pattern, { chunks: hasFlag("--chunks", argv) });
      if (hasFlag("--json", argv)) printJson(result);
      else console.log(JSON.stringify(result, null, 2));
      exit(0);
    }

    if (sub === "wait-until") {
      const args = positionalArgs(argv.slice(2));
      const token = args[0];
      const target = args.slice(1).join(" ");
      const regex = readArg("--regex", argv);
      if (!token || (!target && !regex)) throw new Error("Usage: pbc tab wait-until <id|match|active> <selector|text> [--regex <pattern>] [--enabled] [--timeout <ms>] [--frame <name-or-url>] [--json] [--port 9222]");
      const result = await waitUntilTab(port, token, target, { enabled: hasFlag("--enabled", argv), timeout: readArg("--timeout", argv), frame: readArg("--frame", argv), regex });
      if (hasFlag("--json", argv)) printJson(result);
      else console.log(`[pbc] Ready: ${JSON.stringify(regex ? `/${regex}/` : target)}`);
      exit(0);
    }

    if (sub === "cert") {
      const token = argv[2];
      if (!token || token.startsWith("-")) throw new Error("Usage: pbc tab cert <id|match|active> [--json] [--port 9222]");
      const result = await certificateTab(port, token);
      if (hasFlag("--json", argv)) printJson(result);
      else console.log(JSON.stringify(result, null, 2));
      exit(0);
    }

    if (sub === "headers") {
      const token = argv[2];
      if (!token || token.startsWith("-")) throw new Error("Usage: pbc tab headers <id|match|active> [--json] [--port 9222]");
      const result = await headersTab(port, token);
      if (hasFlag("--json", argv)) printJson(result);
      else console.log(JSON.stringify(result, null, 2));
      exit(0);
    }

    if (sub === "activate") {
      const token = argv[2];
      if (!token || token.startsWith("-")) {
        console.log("Usage: pbc tab activate <id|match> [--port 9222]");
        exit(1);
      }
      const result = await activateTab(port, token);
      console.log(`[pbc] Focused tab [${result.id}] ${result.url}`);
      exit(0);
    }

    if (sub === "goto") {
      const token = argv[2];
      const url = stripOuterQuotes(argv[3]);
      if (!token || token.startsWith("-") || !url || url.startsWith("-")) {
        console.log("Usage: pbc tab goto <id|match|active> <url> [--trace] [--trace-dir <path>] [--port 9222]");
        exit(1);
      }
      const result = await runWithTrace({
        enabled: hasFlag("--trace", argv),
        port,
        token,
        frame: null,
        commandName: "tab-goto",
        argv,
      }, () => gotoTab(port, token, url));
      console.log(`[pbc] Reused tab [${result.id}] ${result.url}`);
      exit(0);
    }

    if (sub === "close") {
      const token = argv[2];
      if (!token || token.startsWith("-")) {
        console.log("Usage: pbc tab close <id|match> [--port 9222]");
        exit(1);
      }
      const result = await closeTab(port, token);
      console.log(`[pbc] Closed tab [${result.id}] ${result.url}`);
      if (result.shifted && result.shifted.length > 0) {
        console.log(
          `[pbc] Note: ${result.shifted.length} open tab(s) had ids after [${result.id}] and will be renumbered (e.g. [${result.shifted[0].id}] gets a lower id). Run 'pbc tab list' for the current ids.`
        );
      }
      exit(0);
    }

    if (sub === "frames") {
      const token = argv[2];
      if (!token || token.startsWith("-")) {
        console.log("Usage: pbc tab frames <id|match|active> [--port 9222]");
        exit(1);
      }
      const frames = await listFrames(port, token);
      for (const frame of frames) {
        const element = frame.element
          ? [
              frame.element.id ? `id=${frame.element.id}` : null,
              frame.element.name ? `name=${frame.element.name}` : null,
              frame.element.src ? `src=${frame.element.src}` : null,
            ].filter(Boolean).join(" | ")
          : "";
        console.log(`${frame.isMain ? "*" : " "} [${frame.index}] ${frame.name || "(no name)"} | ${frame.url}${element ? ` | ${element}` : ""}`);
      }
      exit(0);
    }

    if (sub === "inspect") {
      const token = argv[2];
      const frame = readArg("--frame", argv);
      if (!token || token.startsWith("-")) {
        console.log("Usage: pbc tab inspect <id|match|active> [--frame <name-or-url>] [--port 9222]");
        exit(1);
      }
      const info = await inspectFields(port, token, { frame });
      console.log(`[pbc] Frame: ${info.frame.name || "(no name)"} | ${info.frame.url}`);
      for (const control of info.controls) {
        const parts = [
          `[${control.index}]`,
          `${control.tag}/${control.type}`,
          control.required ? "required" : null,
          control.disabled ? "disabled" : null,
          control.name ? `name=${control.name}` : null,
          control.id ? `id=${control.id}` : null,
          control.label ? `label=${JSON.stringify(control.label)}` : null,
          control.placeholder ? `placeholder=${JSON.stringify(control.placeholder)}` : null,
          control.value ? `value=${JSON.stringify(control.value)}` : null,
          control.text && !control.value ? `text=${JSON.stringify(control.text)}` : null,
        ].filter(Boolean);
        console.log(parts.join(" | "));
      }
      exit(0);
    }

    if (sub === "snapshot") {
      const args = positionalArgs(argv.slice(2));
      const token = args[0];
      const frame = readArg("--frame", argv);
      if (!token || token.startsWith("-")) {
        console.log("Usage: pbc tab snapshot <id|match|active> [--frame <name-or-url>] [--json] [--trace] [--trace-dir <path>] [--port 9222]");
        exit(1);
      }
      const info = await runWithTrace({
        enabled: hasFlag("--trace", argv),
        port,
        token,
        frame,
        commandName: "tab-snapshot",
        argv,
      }, () => snapshotTab(port, token, { frame }));
      if (hasFlag("--json", argv)) printJson(info);
      else renderSnapshot(info);
      exit(0);
    }

    if (sub === "text") {
      const args = positionalArgs(argv.slice(2));
      const token = args[0];
      const frame = readArg("--frame", argv);
      if (!token || token.startsWith("-")) {
        console.log("Usage: pbc tab text <id|match|active> [--frame <name-or-url>] [--include-values] [--json] [--trace] [--trace-dir <path>] [--port 9222]");
        exit(1);
      }
      const info = await runWithTrace({
        enabled: hasFlag("--trace", argv),
        port,
        token,
        frame,
        commandName: "tab-text",
        argv,
      }, () => textTab(port, token, { frame, includeValues: hasFlag("--include-values", argv) }));
      if (hasFlag("--json", argv)) printJson(info);
      else {
        console.log(`[pbc] Frame: ${info.frame.name || "(no name)"} | ${info.frame.url}`);
        console.log(info.text);
      }
      exit(0);
    }

    if (sub === "click" || sub === "rclick") {
      const rightClick = sub === "rclick";
      const args = positionalArgs(argv.slice(2));
      const token = args[0];
      const target = args.slice(1).join(" ");
      const frame = readArg("--frame", argv);
      if (!token || !target) {
        console.log(`Usage: pbc tab ${sub} <id|match|active> <ref|selector|text> [--frame <name-or-url>] [--trace] [--trace-dir <path>] [--port 9222]`);
        exit(1);
      }
      const result = await runWithTrace({
        enabled: hasFlag("--trace", argv),
        port,
        token,
        frame,
        commandName: rightClick ? "tab-rclick" : "tab-click",
        argv,
      }, () => clickTab(port, token, target, { frame, button: rightClick ? "right" : "left" }));
      console.log(`[pbc] ${rightClick ? "Right-clicked" : "Clicked"} ${result.mode} ${JSON.stringify(result.clicked)}.`);
      exit(0);
    }

    if (sub === "hold") {
      const args = positionalArgs(argv.slice(2));
      const token = args[0];
      const target = args.slice(1).join(" ");
      const frame = readArg("--frame", argv);
      const holdMs = readArg("--hold-ms", argv);
      const untilGone = hasFlag("--until-gone", argv) ? (readArg("--until-gone", argv) || "") : undefined;
      const untilVisible = readArg("--until-visible", argv);
      const untilText = readArg("--until-text", argv);
      const timeoutMs = readArg("--timeout-ms", argv);
      if (!token || !target) {
        console.log("Usage: pbc tab hold <id|match|active> <ref|selector|text> [--hold-ms N] [--until-gone [<selector>]] [--until-visible <selector>] [--until-text <text>] [--timeout-ms N] [--frame <name-or-url>] [--trace] [--trace-dir <path>] [--port 9222]");
        exit(1);
      }
      const result = await runWithTrace({
        enabled: hasFlag("--trace", argv),
        port,
        token,
        frame,
        commandName: "tab-hold",
        argv,
      }, () => holdTab(port, token, target, { frame, holdMs, untilGone, untilVisible, untilText, timeoutMs }));
      console.log(`[pbc] Held ${result.mode} ${JSON.stringify(result.held)} for ${result.heldMs}ms (${result.condition}).`);
      exit(0);
    }

    if (sub === "test-hold") {
      const args = positionalArgs(argv.slice(2));
      const token = args[0];
      const target = args.slice(1).join(" ");
      const frame = readArg("--frame", argv);
      const holdMs = readArg("--hold-ms", argv);
      const timeoutMs = readArg("--timeout-ms", argv);
      if (!token || !target) {
        console.log("Usage: pbc tab test-hold <id|match|active> <ref|selector|text> [--hold-ms N] [--timeout-ms N] [--frame <name-or-url>] [--trace] [--trace-dir <path>] [--port 9222]");
        exit(1);
      }
      const result = await runWithTrace({
        enabled: hasFlag("--trace", argv),
        port,
        token,
        frame,
        commandName: "tab-test-hold",
        argv,
      }, () => testHoldTab(port, token, target, { frame, holdMs, timeoutMs }));
      console.log(`[pbc] Test-held ${result.mode} ${JSON.stringify(result.held)} for ${result.heldMs}ms. Changes: ${result.changed ? result.mutations.length : 0}`);
      if (result.changed) {
        for (const line of result.mutations) console.log(`  - ${line}`);
      } else {
        console.log("  (no DOM changes observed)");
      }
      exit(0);
    }

    if (sub === "press") {
      const args = positionalArgs(argv.slice(2));
      const token = args[0];
      const key = args.slice(1).join(" ");
      const frame = readArg("--frame", argv);
      if (!token || !key) {
        console.log("Usage: pbc tab press <id|match|active> <key> [--frame <name-or-url>] [--trace] [--trace-dir <path>] [--port 9222]");
        exit(1);
      }
      const result = await runWithTrace({
        enabled: hasFlag("--trace", argv),
        port,
        token,
        frame,
        commandName: "tab-press",
        argv,
      }, () => pressKey(port, token, key, { frame }));
      console.log(`[pbc] Pressed ${JSON.stringify(result.pressed)} on ${result.url}`);
      exit(0);
    }

    if (sub === "fill") {
      const args = positionalArgs(argv.slice(2));
      const token = args[0];
      const target = args[1];
      const value = args.slice(2).join(" ");
      const frame = readArg("--frame", argv);
      if (!token || !target || value.length === 0) {
        console.log("Usage: pbc tab fill <id|match|active> <ref|selector|label> <value> [--frame <name-or-url>] [--trace] [--trace-dir <path>] [--port 9222]");
        exit(1);
      }
      const result = await runWithTrace({
        enabled: hasFlag("--trace", argv),
        port,
        token,
        frame,
        commandName: "tab-fill",
        argv,
      }, () => fillTab(port, token, target, value, { frame }));
      console.log(`[pbc] Filled ${result.mode} ${JSON.stringify(result.filled)} using ${result.method}.`);
      exit(0);
    }

    if (sub === "type") {
      const args = positionalArgs(argv.slice(2));
      const token = args[0];
      const target = args[1];
      const value = args.slice(2).join(" ");
      const frame = readArg("--frame", argv);
      if (!token || !target || value.length === 0) {
        console.log("Usage: pbc tab type <id|match|active> <ref|selector|label> <text> [--delay-ms N] [--clear] [--frame <name-or-url>] [--trace] [--trace-dir <path>] [--port 9222]");
        exit(1);
      }
      const result = await runWithTrace({
        enabled: hasFlag("--trace", argv),
        port,
        token,
        frame,
        commandName: "tab-type",
        argv,
      }, () => typeTab(port, token, target, value, {
        frame,
        delayMs: readArg("--delay-ms", argv),
        clear: hasFlag("--clear", argv),
      }));
      console.log(`[pbc] Typed ${result.mode} ${JSON.stringify(result.typed)} using ${result.method} (delay=${result.delayMs}ms${result.clear ? ", cleared first" : ""}).`);
      exit(0);
    }

    if (sub === "upload") {
      const args = positionalArgs(argv.slice(2));
      const token = args[0];
      const target = args[1];
      const filePaths = args.slice(2);
      const frame = readArg("--frame", argv);
      if (!token || !target || filePaths.length === 0) {
        console.log("Usage: pbc tab upload <id|match|active> <ref|selector|text> <absolute-file-path...> [--frame <name-or-url>] [--trace] [--trace-dir <path>] [--port 9222]");
        exit(1);
      }
      const result = await runWithTrace({
        enabled: hasFlag("--trace", argv),
        port,
        token,
        frame,
        commandName: "tab-upload",
        argv,
      }, () => uploadTab(port, token, target, filePaths, { frame }));
      console.log(`[pbc] Uploaded ${result.files.length} file(s) to ${result.mode} ${JSON.stringify(result.uploaded)} on ${result.url}`);
      exit(0);
    }

    if (sub === "download") {
      const args = positionalArgs(argv.slice(2));
      const token = args[0];
      const target = args[1];
      const outputPath = args[2] ? path.resolve(args[2]) : null;
      const frame = readArg("--frame", argv);
      if (!token || !target) {
        console.log("Usage: pbc tab download <id|match|active> <url|ref|selector|text> [output-path] [--frame <name-or-url>] [--trace] [--trace-dir <path>] [--port 9222]");
        exit(1);
      }
      const result = await runWithTrace({
        enabled: hasFlag("--trace", argv),
        port,
        token,
        frame,
        commandName: "tab-download",
        argv,
      }, () => downloadTab(port, token, target, outputPath, { frame }));
      console.log(`[pbc] Downloaded ${result.mode} via ${result.method}: ${result.path} (${result.bytes} bytes)`);
      exit(0);
    }

    if (sub === "pdf") {
      const args = positionalArgs(argv.slice(2));
      const token = args[0];
      const outputPath = path.resolve(args[1] || defaultPdfPath());
      if (!token || token.startsWith("-")) {
        console.log("Usage: pbc tab pdf <id|match|active> [path] [--landscape] [--scale <n>] [--paper-width <n>] [--paper-height <n>] [--pages <ranges>] [--port 9222]");
        exit(1);
      }
      fs.mkdirSync(path.dirname(outputPath), { recursive: true });
      const result = await pdfTab(port, token, outputPath, {
        landscape: hasFlag("--landscape", argv),
        scale: readArg("--scale", argv),
        paperWidth: readArg("--paper-width", argv),
        paperHeight: readArg("--paper-height", argv),
        pages: readArg("--pages", argv),
      });
      console.log(`[pbc] PDF saved: ${result.path}`);
      exit(0);
    }

    if (sub === "screenshot") {
      const args = positionalArgs(argv.slice(2));
      const token = args[0];
      const outputPath = path.resolve(args[1] || defaultScreenshotPath());
      if (!token || token.startsWith("-")) {
        console.log("Usage: pbc tab screenshot <id|match|active> [path] [--full-page] [--trace] [--trace-dir <path>] [--port 9222]");
        exit(1);
      }
      fs.mkdirSync(path.dirname(outputPath), { recursive: true });
      const result = await runWithTrace({
        enabled: hasFlag("--trace", argv),
        port,
        token,
        frame: null,
        commandName: "tab-screenshot",
        argv,
      }, () => screenshotTab(port, token, outputPath, { fullPage: hasFlag("--full-page", argv) }));
      console.log(`[pbc] Screenshot saved: ${result.path}`);
      exit(0);
    }

    if (sub === "eval") {
      const args = positionalArgs(argv.slice(2));
      const token = args[0];
      const hasExternalSource = Boolean(readArg("--file", argv) || readArg("--base64", argv));
      const source = hasExternalSource
        ? readTextInput(argv, "--file", "--base64", "JavaScript source")
        : args.slice(1).join(" ");
      const frame = readArg("--frame", argv);
      if (!token || !source) {
        console.log("Usage: pbc tab eval <id|match|active> <javascript>|--file <javascript-file>|--base64 <base64-javascript> [--frame <name-or-url>] [--json] [--trace] [--trace-dir <path>] [--port 9222]");
        exit(1);
      }
      const result = await runWithTrace({
        enabled: hasFlag("--trace", argv),
        port,
        token,
        frame,
        commandName: "tab-eval",
        argv,
      }, () => evalTab(port, token, source, { frame }));
      if (hasFlag("--json", argv)) printJson(result);
      else if (typeof result.value === "string") console.log(result.value);
      else printJson(result.value);
      exit(0);
    }

    if (sub === "deflate") {
      const token = positionalArgs(argv.slice(2))[0];
      if (!token) {
        console.log("Usage: pbc tab deflate <id|match|active> [--port 9222]");
        exit(1);
      }
      const result = await deflateTab(port, token);
      console.log(
        `[pbc] Memory pressure + forced GC sent to [${result.id}] ${result.url || "(no url)"}` +
          ` | renderer largest WS: ${result.largestRendererMbBefore} MB -> ${result.largestRendererMbAfter} MB (freed ${result.freedMb} MB)`
      );
      if (!result.forcedGc && !result.pressureNotification) {
        console.log("[pbc] The renderer did not accept either request - if it stays bloated, recycle the tab: pbc tab unstick <id> --reopen");
      }
      exit(0);
    }

    if (sub === "drag" || sub === "click-drag") {
      const args = positionalArgs(argv.slice(2));
      const token = args[0];
      const sourceRef = args[1];
      const destinationRef = args[2]?.toLowerCase() === "to" ? args[3] : args[2];
      if (!token || !sourceRef || !destinationRef) {
        console.log("Usage: pbc tab drag <id|match|active> <from-ref> [to] <to-ref> [--trace] [--trace-dir <path>] [--port 9222]");
        exit(1);
      }
      const result = await runWithTrace({
        enabled: hasFlag("--trace", argv),
        port,
        token,
        commandName: "tab-drag",
        argv,
      }, () => dragTab(port, token, sourceRef, destinationRef));
      console.log(`[pbc] Dragged ${result.source} to ${result.destination} (${result.mode}).`);
      exit(0);
    }

    if (sub === "hover") {
      const args = positionalArgs(argv.slice(2));
      const token = args[0];
      const target = args.slice(1).join(" ").trim();
      if (!token || !target) {
        console.log("Usage: pbc tab hover <id|match|active> <ref|selector|text> [--highlight-ms N] [--no-highlight] [--frame <name-or-url>] [--json] [--port 9222]");
        exit(1);
      }
      const result = await hoverTab(port, token, target, {
        frame: readArg("--frame", argv),
        highlight: !hasFlag("--no-highlight", argv),
        highlightMs: Number(readArg("--highlight-ms", argv) || 6000),
      });
      if (hasFlag("--json", argv)) printJson(result);
      else {
        console.log(`[pbc] Moved cursor onto ${result.mode} target: ${result.element}`);
        console.log(`[pbc] Nothing was clicked. Screenshot now to verify, then click by ref/selector when sure.`);
      }
      exit(0);
    }

    if (sub === "unstick") {
      const token = positionalArgs(argv.slice(2))[0];
      if (!token) {
        console.log("Usage: pbc tab unstick <id|match|active> [--reopen] [--port 9222]");
        exit(1);
      }
      const result = await unstickTab(port, token, { reopen: hasFlag("--reopen", argv) });
      if (!result.matched) {
        console.log(`[pbc] No page target matched "${token}".`);
        exit(1);
      }
      if (!result.closed) {
        console.log(`[pbc] Could not close ${result.url || result.id} through the browser-level endpoint.`);
        exit(1);
      }
      console.log(
        `[pbc] Closed stuck tab ${result.url || result.id}` +
          (result.title ? ` (${result.title})` : "") +
          " via browser-level close (works without the renderer).",
      );
      if (result.reopen) {
        if (result.reopen.ok) console.log(`[pbc] Reopened ${result.reopen.url}`);
        else console.log(`[pbc] Reopen failed: ${result.reopen.error}`);
      }
      exit(0);
    }

    if (sub === "prune") {
      const keep = readArg("--keep", argv);
      const closed = await pruneDuplicateTabs(port, keep);
      if (!closed.length) {
        console.log("[pbc] No exact-duplicate tabs found.");
        exit(0);
      }
      for (const tabInfo of closed) console.log(`[pbc] Closed duplicate [${tabInfo.id}] ${tabInfo.url}`);
      exit(0);
    }

    usage(1);
  }

  if (cmd === "pw") {
    const args = argv.slice(1);
    if (args.length === 0) {
      console.log("Pass Playwright CLI args, e.g.: pbc pw open https://example.com");
      exit(1);
    }
    const status = runPlaywrightCli(args);
    const maybeRef = args.find((a) => /^e\d+$/i.test(String(a)));
    const isRefCommand = ["click", "dblclick", "fill", "hover", "check", "uncheck", "select", "drag", "screenshot"].includes(String(args[0] || "").toLowerCase());
    if (status !== 0 && isRefCommand && maybeRef) {
      console.log("");
      console.log(`[pbc] Command failed on ref ${maybeRef}. Taking a fresh snapshot so you can retry with new refs...`);
      runPlaywrightCli(["snapshot"]);
    }
    exit(status);
  }

  usage(1);
}

main()
  .then((code) => {
    finish(typeof code === "number" ? code : 0);
  })
  .catch((error) => {
    if (error instanceof CliExit) return finish(error.code);
    console.error(error);
    finish(1);
  });
