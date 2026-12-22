// Runs PBC against a private headless Chrome (own port, empty profile). It never touches
// the persistent browser on the default port.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { CHROME_EXE } = require("../config");
const { looksLikeSelector } = require("../tab_tools");

const CLI = path.join(__dirname, "..", "cli.js");
const SEARCH = 'input[placeholder="Search across your channel"]';

// A shadow-DOM form on a page that reloads to apply a theme change, as some real sites do.
const PAGE = `<!doctype html><title>PBC test</title><div id="host"></div>
<script>
  const root = document.getElementById("host").attachShadow({ mode: "open" });
  root.innerHTML = '<input id="search" placeholder="Search across your channel" value="old">' +
    '<input id="draft"><input id="locked" disabled><button type="button" data-name="Save changes">Save</button>' +
    '<button type="button" id="off" disabled>Locked</button><my-button label="Save draft"></my-button>' +
    '<div style="position:relative"><button type="button" id="covered">Covered</button>' +
    '<div id="cover" style="position:absolute;inset:0"></div></div>';
  window.clicks = 0;
  const custom = root.querySelector("my-button");
  custom.attachShadow({ mode: "open" }).innerHTML = "<button>Draft</button>";
  custom.addEventListener("click", () => { window.clicks += 10; });
  root.querySelector("button").addEventListener("click", () => { window.clicks += 1; });
  window.seen = [];
  const dark = matchMedia("(prefers-color-scheme: dark)");
  dark.addEventListener("change", () => location.reload());
  document.addEventListener("visibilitychange", () => seen.push(document.visibilityState));
  for (const type of ["focus", "blur"]) addEventListener(type, () => seen.push(type));
</script>`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let server, origin, chrome, port, workDir;

function pbc(...args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [CLI, ...args, "--port", String(port)], {
      env: { ...process.env, TEMP: workDir, TMP: workDir },
      windowsHide: true,
    });
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk; });
    child.stderr.on("data", (chunk) => { output += chunk; });
    child.on("close", (code) => resolve({ code, output }));
  });
}

async function targets() {
  return (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
}

async function evaluate(name, expression) {
  const target = (await targets()).find((entry) => entry.url.endsWith(`?${name}`));
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  const reply = new Promise((resolve) => { ws.onmessage = (event) => resolve(JSON.parse(event.data)); });
  ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, returnByValue: true } }));
  const { result } = await reply;
  ws.close();
  assert.equal(result.exceptionDetails, undefined, JSON.stringify(result.exceptionDetails));
  return result.result.value;
}

// Open a page, leave unsaved input in it, and return a check that it is all still there.
async function openPage(name) {
  await fetch(`http://127.0.0.1:${port}/json/new?${origin}/?${name}`, { method: "PUT" });
  for (let i = 0; i < 50; i += 1) {
    if (await evaluate(name, "typeof clicks === 'number' && document.readyState === 'complete'").catch(() => false)) break;
    await sleep(100);
  }
  assert.equal(await evaluate(name, "matchMedia('(prefers-color-scheme: dark)').matches"), true, "test needs a dark-mode Chrome");
  const started = await evaluate(name, "root.getElementById('draft').value = 'unsaved'; window.marker = 'kept'; performance.timeOrigin");
  return async () => {
    await sleep(700); // a reload caused by the detach would start now
    assert.deepEqual(
      await evaluate(name, "({ marker: window.marker, started: performance.timeOrigin, draft: root.getElementById('draft').value })"),
      { marker: "kept", started, draft: "unsaved" },
      "the page reloaded or lost its unsaved input"
    );
  };
}

before(async () => {
  workDir = fs.mkdtempSync(path.join(os.tmpdir(), "pbc-test-"));
  server = http.createServer((request, response) => {
    response.setHeader("content-type", "text/html");
    response.end(PAGE);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${server.address().port}`;

  const profile = path.join(workDir, "profile");
  chrome = spawn(CHROME_EXE, [
    "--headless=new", "--force-dark-mode", "--remote-debugging-port=0", "--remote-allow-origins=*",
    `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "about:blank",
  ], { stdio: "ignore" });
  for (let i = 0; i < 100 && !port; i += 1) {
    await sleep(100);
    try { port = Number(fs.readFileSync(path.join(profile, "DevToolsActivePort"), "utf8").split("\n")[0]); } catch {}
  }
  assert.ok(port && port !== 9222, "private Chrome did not start");
});

after(async () => {
  const exited = new Promise((resolve) => chrome.once("exit", resolve));
  chrome.kill();
  await exited;
  server.closeAllConnections();
  server.close();
  await sleep(500);
  fs.rmSync(workDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

test("CSS attribute selectors are selectors, labels are not", () => {
  for (const target of [
    SEARCH, "input[placeholder='two words']", '[aria-label="Close dialog"]', '[title*="two words" i]',
    'ytcp-button[label="Save draft"]', 'form.main > input[name="first name"]', 'input[type=text]:not(.a)',
    "#id", ".class", "button", "css=form input", "//input",
  ]) assert.equal(looksLikeSelector(target), true, target);
  for (const target of [
    "Select A Subcategory", "Search across your channel", "text=button", 'label=input[a="b c"]',
    "Items [new] today", "Name (required)", "Save", "",
  ]) assert.equal(looksLikeSelector(target), false, target);
});

test("type, fill and click keep the page when they succeed", async () => {
  const typeKept = await openPage("type");
  const typed = await pbc("tab", "type", "?type", SEARCH, "typed text", "--clear");
  assert.equal(typed.code, 0, typed.output);
  assert.equal(await evaluate("type", "root.getElementById('search').value"), "typed text");
  await typeKept();

  const fillKept = await openPage("fill");
  const filled = await pbc("tab", "fill", "?fill", SEARCH, "filled text");
  assert.equal(filled.code, 0, filled.output);
  assert.equal(await evaluate("fill", "root.getElementById('search').value"), "filled text");
  await fillKept();

  const clickKept = await openPage("click");
  const clicked = await pbc("tab", "click", "?click", 'button[data-name="Save changes"]');
  assert.equal(clicked.code, 0, clicked.output);
  assert.equal(await evaluate("click", "clicks"), 1);
  const custom = await pbc("tab", "click", "?click", 'my-button[label="Save draft"]');
  assert.equal(custom.code, 0, custom.output);
  assert.equal(await evaluate("click", "clicks"), 11);
  const covered = await pbc("tab", "click", "?click", "#covered");
  assert.match(covered.output, /intercepted by <div> #cover/);
  await clickKept();
});

test("type, fill and click keep the page when they fail", async () => {
  const cases = [
    ["type-missing", "type", 'input[placeholder="Not here"]', "x", "--clear"],
    ["fill-disabled", "fill", "#locked", "x"],
    ["click-disabled", "click", "#off"],
  ];
  const kept = [];
  for (const [name] of cases) kept.push(await openPage(name));
  await Promise.all(cases.map(async ([name, command, ...args]) => {
    const result = await pbc("tab", command, `?${name}`, ...args);
    assert.equal(result.code, 1, `${name}: ${result.output}`);
  }));
  for (const check of kept) await check();
});

test("attaching does not disturb other tabs", async () => {
  const kept = await openPage("background");
  await openPage("foreground");
  await sleep(300);
  await evaluate("background", "seen.length = 0");
  const result = await pbc("tab", "fill", "?foreground", SEARCH, "x");
  assert.equal(result.code, 0, result.output);
  await kept();
  assert.deepEqual(await evaluate("background", "seen"), []);
});

test("commands exit cleanly with their own exit code", async () => {
  await openPage("exit");
  const runs = await Promise.all([
    ...Array.from({ length: 4 }, () => pbc("tab", "inspect", "?exit")),
    ...Array.from({ length: 4 }, () => pbc("tab", "eval", "?exit", "6 * 7")),
    pbc("tab", "list"),
  ]);
  for (const { code, output } of runs) {
    assert.doesNotMatch(output, /Assertion failed/);
    assert.equal(code, 0, output);
  }
  assert.match(runs[4].output, /42/);
  assert.equal((await pbc("tab", "eval", "?exit", "nope.nope")).code, 1);
});
