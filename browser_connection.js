const { chromium } = require("playwright-core");

// Commands Playwright sends to every open tab as soon as it attaches, to turn the
// browser into a predictable test environment. PBC attaches to the user's own
// browser, where each of them is visible to the pages:
//  - setEmulatedMedia forces prefers-color-scheme to "light" while attached. In a
//    dark-mode Chrome that is a theme change in every tab, and sites that reload to
//    apply a theme lose their unsaved form input.
//  - setFocusEmulationEnabled makes hidden tabs report visible + focused, then hidden
//    + blurred again on detach.
//  - setFontFamilies replaces the user's font settings.
// They are answered locally and never sent, except by keepTabActive() below.
const PAGE_VISIBLE_DEFAULTS = new Set([
  "Emulation.setEmulatedMedia",
  "Emulation.setFocusEmulationEnabled",
  "Page.setFontFamilies",
]);

const transports = new WeakMap();

function serverObject(clientObject) {
  return clientObject?._connection?.toImpl?.(clientObject) || null;
}

function muteTransport(transport) {
  const send = transport.send;
  transport.send = function (message) {
    if (!PAGE_VISIBLE_DEFAULTS.has(message?.method)) return send.call(this, message);
    if (message.params?.pbcTarget) {
      const { pbcTarget, ...params } = message.params;
      return send.call(this, { ...message, params });
    }
    const reply = { id: message.id, result: {} };
    if (message.sessionId) reply.sessionId = message.sessionId;
    setImmediate(() => transport.onmessage?.(reply));
  };
}

function installQuietAttach() {
  const browserType = serverObject(chromium);
  const connect = browserType?._connectOverCDPImpl;
  if (typeof connect !== "function" || browserType.__pbcQuietAttach) return;
  browserType.__pbcQuietAttach = true;
  browserType._connectOverCDPImpl = async function (progress, transport, ...rest) {
    muteTransport(transport);
    const browser = await connect.call(this, progress, transport, ...rest);
    transports.set(browser, transport);
    return browser;
  };
}

// Attach to the user's running Chrome without changing anything its pages can see.
async function connectBrowser(port, options = {}) {
  installQuietAttach();
  // noDefaults is Playwright's own switch for this (1.60+, ignored before that). It
  // does not cover focus emulation, so the transport filter is needed either way.
  return chromium.connectOverCDP(`http://127.0.0.1:${port}`, { ...options, noDefaults: true });
}

// Let one tab take input even if another command brings a different tab to the front
// meanwhile. Chrome does not acknowledge mouse input to a hidden tab, so without this
// the command would hang. Ends when PBC disconnects.
async function keepTabActive(page) {
  const session = await page.context().newCDPSession(page);
  await session.send("Emulation.setFocusEmulationEnabled", { enabled: true, pbcTarget: true });
}

async function disconnectBrowser(browser) {
  if (!browser) return;
  const transport = transports.get(serverObject(browser));
  // connectOverCDP exposes Chrome's persistent context. A normal browser.close()
  // sends Browser.close to Chrome, which shuts down the user-owned browser and
  // causes its tabs to reload when the supervisor brings it back. Use
  // Playwright's connection-only close path so this CLI detaches without
  // closing the attached Chrome instance.
  browser._shouldCloseConnectionOnClose = true;
  // Playwright's built-in connection-only close path normally gets this event
  // from its remote-browser connector. connectOverCDP does not wire it, so
  // mirror that connector's local disconnected notification before closing.
  browser._connection.once("close", () => {
    setTimeout(() => browser._didClose(), 0);
  });
  await browser.close();
  // The path above only closes Playwright's in-process client. Close the CDP socket
  // too, so Chrome sees the detach now and the process can exit on its own.
  transport?.close();
}

module.exports = { connectBrowser, disconnectBrowser, keepTabActive };
