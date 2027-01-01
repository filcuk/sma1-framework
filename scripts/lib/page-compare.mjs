/**
 * Load a fork's pages in headless Chromium and compare them before and after an
 * upgrade (framework maintainers only; not part of the synced catalogue).
 *
 * Covers the state right after load. It does not click through the app.
 */

import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const SETTLE_MS = 1_000;
const LOAD_TIMEOUT_MS = 20_000;

/** Height changes below both limits are normal styling drift. */
const MIN_HEIGHT_CHANGE_PX = 40;
const MIN_HEIGHT_CHANGE_RATIO = 0.25;

const MIME = {
  ".css": "text/css",
  ".html": "text/html",
  ".js": "text/javascript",
  ".json": "application/json",
  ".mjs": "text/javascript",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};

/** @returns {Promise<import("playwright").Browser | null>} `null` when Chromium is not installed */
export async function launchBrowser() {
  try {
    const { chromium } = await import("playwright");
    return await chromium.launch();
  } catch {
    return null;
  }
}

/** Serve `root` on a free local port. */
async function serve(root) {
  const server = http.createServer((request, response) => {
    const { pathname } = new URL(request.url, "http://localhost");
    const file = path.join(root, decodeURIComponent(pathname));
    if (path.relative(root, file).startsWith("..")) {
      response.writeHead(403).end();
      return;
    }
    fs.readFile(file, (error, data) => {
      response.writeHead(error ? 404 : 200, {
        "content-type": MIME[path.extname(file)] ?? "application/octet-stream",
      });
      response.end(data);
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, origin: `http://127.0.0.1:${server.address().port}` };
}

/** Runs in the page: what a user can see of each element with an id in `main`. */
function readElements() {
  const clips = (style) => /hidden|clip/.test(`${style.overflowX} ${style.overflowY}`);
  const root = document.querySelector("main") ?? document.body;
  return [...root.querySelectorAll("[id]")].map((element) => {
    let { top, bottom, left, right } = element.getBoundingClientRect();
    const parents = [];
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      if (parent.id) parents.push(parent.id);
      // A collapsed panel keeps full-size content inside a zero-height clip.
      if (parent !== document.body && clips(getComputedStyle(parent))) {
        const box = parent.getBoundingClientRect();
        top = Math.max(top, box.top);
        bottom = Math.min(bottom, box.bottom);
        left = Math.max(left, box.left);
        right = Math.min(right, box.right);
      }
    }
    const shown = element.checkVisibility({ visibilityProperty: true });
    return {
      id: element.id,
      parents,
      height: shown && right - left > 1 && bottom - top > 1 ? Math.round(bottom - top) : 0,
      inert: Boolean(element.closest("[inert]")),
    };
  });
}

/**
 * @typedef {{ id: string, parents: string[], height: number, inert: boolean }} PageElement
 * @typedef {{ errors: string[], elements: PageElement[] }} PageState
 */

/**
 * @param {import("playwright").Browser} browser
 * @param {string} root fork checkout
 * @returns {Promise<Record<string, PageState>>} keyed by HTML file name
 */
export async function capturePages(browser, root) {
  const { server, origin } = await serve(root);
  const context = await browser.newContext({
    viewport: { width: 1200, height: 1000 },
    reducedMotion: "reduce",
  });
  // Keep results repeatable: nothing outside the app is loaded.
  await context.route(
    (url) => url.origin !== origin,
    (route) => route.abort()
  );
  try {
    const files = fs.readdirSync(root).filter((name) => name.endsWith(".html"));
    const states = await Promise.all(
      files.map(async (file) => {
        const errors = new Set();
        const add = (text) => errors.add(text.replaceAll(origin, "").split("\n")[0]);
        const page = await context.newPage();
        page.on("pageerror", (error) => add(error.message));
        page.on("console", (message) => {
          // Failed requests are reported below, with their path.
          if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) {
            add(message.text());
          }
        });
        page.on("response", (response) => {
          if (response.status() >= 400 && !response.url().endsWith("/favicon.ico")) {
            add(`${response.status()} ${response.url()}`);
          }
        });
        try {
          await page.goto(`${origin}/${file}`, { waitUntil: "load", timeout: LOAD_TIMEOUT_MS });
          await page.waitForTimeout(SETTLE_MS);
          return [file, { errors: [...errors], elements: await page.evaluate(readElements) }];
        } catch (error) {
          add(`page did not load: ${error.message}`);
          return [file, { errors: [...errors], elements: [] }];
        }
      })
    );
    return Object.fromEntries(states);
  } finally {
    await context.close();
    server.close();
  }
}

/**
 * @param {PageElement[]} before
 * @param {PageElement[]} after
 * @returns {string[]}
 */
function compareElements(before, after) {
  const old = new Map(before.map((element) => [element.id, element]));
  /** @type {Map<string, { kind: "shown" | "gone" | "height", text: string, parents: string[] }>} */
  const changes = new Map();
  for (const { id, parents, height, inert } of after) {
    const was = old.get(id);
    old.delete(id);
    if (!was) continue;
    const delta = Math.abs(height - was.height);
    if (!was.height && height) {
      const text = `now visible on load (${height}px)${inert ? ", but cannot be clicked" : ""}`;
      changes.set(id, { kind: "shown", text, parents });
    } else if (was.height && !height) {
      changes.set(id, { kind: "gone", text: "no longer visible on load", parents });
    } else if (delta >= MIN_HEIGHT_CHANGE_PX && delta >= was.height * MIN_HEIGHT_CHANGE_RATIO) {
      changes.set(id, { kind: "height", text: `height ${was.height}px → ${height}px`, parents });
    }
  }
  for (const { id, parents, height } of old.values()) {
    if (height) changes.set(id, { kind: "gone", text: "no longer on the page", parents });
  }

  // One cause, one line: the outermost element that appeared or went, and a
  // height change only where nothing inside explains it.
  const explained = new Set([...changes.values()].flatMap((change) => change.parents));
  return [...changes]
    .filter(([id, { kind, parents }]) =>
      kind === "height"
        ? !explained.has(id)
        : !parents.some((parent) => changes.get(parent)?.kind === kind)
    )
    .map(([id, { text }]) => `\`#${id}\`: ${text}`);
}

/**
 * @param {Record<string, PageState>} before
 * @param {Record<string, PageState>} after
 * @returns {{ errors: string[], layout: string[] }} new errors, and visible differences
 */
export function comparePages(before, after) {
  const errors = [];
  const layout = [];
  for (const [file, state] of Object.entries(after)) {
    const was = before[file] ?? { errors: [], elements: [] };
    for (const error of state.errors) {
      if (!was.errors.includes(error)) errors.push(`\`${file}\`: ${error}`);
    }
    for (const change of compareElements(was.elements, state.elements)) {
      layout.push(`\`${file}\` ${change}`);
    }
  }
  return { errors, layout };
}
