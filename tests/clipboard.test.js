import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  clipboardReadUsesPasteMenu,
  pasteFromClipboard,
  resetClipboardReadProbe,
} from "../app/utils/clipboard.js";

/** Minimal DOM-ish globals for clipboard.js + document-listeners.js. */
function installEnv({ readText, permissionsQuery }) {
  /** @type {Map<string, Set<Function>>} */
  const listeners = new Map();
  const doc = {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
  };
  const nav = {
    clipboard: { readText },
    permissions: permissionsQuery ? { query: permissionsQuery } : undefined,
  };
  globalThis.window = {
    isSecureContext: true,
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
  };
  globalThis.document = doc;
  Object.defineProperty(globalThis, "navigator", {
    value: nav,
    configurable: true,
    writable: true,
  });
  resetClipboardReadProbe();

  return {
    /** Simulate the user pressing Ctrl+V (document capture-phase paste). */
    paste(text) {
      const event = {
        clipboardData: { getData: () => text },
        preventDefault() {},
        stopImmediatePropagation() {},
      };
      for (const fn of [...(listeners.get("paste") ?? [])]) fn(event);
    },
    pasteListenerCount: () => listeners.get("paste")?.size ?? 0,
  };
}

const realNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");

beforeEach(() => resetClipboardReadProbe());
afterEach(() => {
  delete globalThis.window;
  delete globalThis.document;
  if (realNavigator) Object.defineProperty(globalThis, "navigator", realNavigator);
  else delete globalThis.navigator;
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const never = () => new Promise(() => {});

describe("clipboardReadUsesPasteMenu", () => {
  it("is false when the clipboard-read permission can be queried", async () => {
    installEnv({
      readText: never,
      permissionsQuery: async () => ({ state: "prompt" }),
    });
    assert.equal(await clipboardReadUsesPasteMenu(), false);
  });

  it("is true when clipboard-read is not a queryable permission", async () => {
    installEnv({
      readText: never,
      permissionsQuery: async () => {
        throw new TypeError("not a valid PermissionName");
      },
    });
    assert.equal(await clipboardReadUsesPasteMenu(), true);
  });

  it("is true when the Permissions API is missing", async () => {
    installEnv({ readText: never });
    assert.equal(await clipboardReadUsesPasteMenu(), true);
  });
});

describe("pasteFromClipboard", () => {
  it("resolves with the read text and never arms the shortcut when allowed", async () => {
    const env = installEnv({
      readText: async () => "a\tb",
      permissionsQuery: async () => ({ state: "granted" }),
    });
    const hints = [];
    const paste = pasteFromClipboard({ onShortcutHint: (r) => hints.push(r) });
    assert.equal(await paste.promise, "a\tb");
    await flush();
    assert.deepEqual(hints, []);
    assert.equal(env.pasteListenerCount(), 0);
  });

  it("falls back to Ctrl+V when the read is denied", async () => {
    const env = installEnv({
      readText: async () => {
        throw new DOMException("denied", "NotAllowedError");
      },
      permissionsQuery: async () => ({ state: "denied" }),
    });
    const hints = [];
    const paste = pasteFromClipboard({ onShortcutHint: (r) => hints.push(r) });
    await flush();
    assert.deepEqual(hints, ["blocked"]);
    env.paste("from shortcut");
    assert.equal(await paste.promise, "from shortcut");
    assert.equal(env.pasteListenerCount(), 0);
  });

  it("on paste-menu browsers, Ctrl+V wins while the menu is still open", async () => {
    const env = installEnv({ readText: never });
    const hints = [];
    const paste = pasteFromClipboard({ onShortcutHint: (r) => hints.push(r) });
    await flush();
    assert.deepEqual(hints, ["menu"]);
    env.paste("via ctrl+v");
    assert.equal(await paste.promise, "via ctrl+v");
  });

  it("on paste-menu browsers, choosing the menu item wins and disarms Ctrl+V", async () => {
    /** @type {(value: string) => void} */
    let resolveRead = () => {};
    const env = installEnv({
      readText: () =>
        new Promise((resolve) => {
          resolveRead = resolve;
        }),
    });
    const paste = pasteFromClipboard();
    await flush();
    assert.equal(env.pasteListenerCount(), 1);
    resolveRead("via menu");
    assert.equal(await paste.promise, "via menu");
    assert.equal(env.pasteListenerCount(), 0);
  });

  it("cancel() resolves null and removes the capture", async () => {
    const env = installEnv({ readText: never });
    const paste = pasteFromClipboard();
    await flush();
    paste.cancel();
    assert.equal(await paste.promise, null);
    assert.equal(env.pasteListenerCount(), 0);
  });
});
