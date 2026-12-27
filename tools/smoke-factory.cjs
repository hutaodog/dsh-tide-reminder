"use strict";

// Unit-level load of the plain-script bundle: verifies the ModuleLoader
// wrapper, dependency wiring, controller construction and slot registration.
// This is not a DOM or visual render; DSH itself remains the render authority.
const fs = require("node:fs");
const path = require("node:path");

const code = fs.readFileSync(path.resolve(__dirname, "..", "client.js"), "utf8");
let entry = null;
const store = new Map();
const timers = [];
const fakeWindow = {
  __ModuleLoader__: { load(def) { entry = def; } },
  localStorage: {
    getItem(key) { return store.has(key) ? store.get(key) : null; },
    setItem(key, value) { store.set(key, String(value)); }
  },
  innerWidth: 1440,
  innerHeight: 900,
  setInterval(fn, delay) { timers.push({ fn, delay }); return timers.length; },
  clearInterval() {}
};
const fakeReact = {
  createElement() { return null; },
  Fragment: Symbol("Fragment"),
  useState(value) { return [typeof value === "function" ? value() : value, () => {}]; },
  useEffect() {},
  useLayoutEffect() {},
  useRef(initial) { return { current: initial }; }
};
new Function("window", code)(fakeWindow);
if (!entry) throw new Error("ModuleLoader.load was not called");
if (entry.id !== "@local/dsh-tide-reminder") throw new Error(`Unexpected module id ${entry.id}`);
const plugin = entry.factory(id => {
  if (id === "react") return fakeReact;
  throw new Error(`Unexpected require ${id}`);
});
if (!Array.isArray(plugin.inject) || !plugin.inject.includes("slots") || !plugin.inject.includes("theme")) {
  throw new Error("Plugin injection contract missing");
}
global.document = { addEventListener() {}, removeEventListener() {} };
const registered = [];
const cleanups = [];
const fakeCtx = {
  effect(fn, label) { const cleanup = fn(); cleanups.push(cleanup); return cleanup; },
  slots: {
    inject(slot, callback) { const result = callback(); return () => {}; },
    register(descriptor, component) { registered.push({ ...descriptor, component }); return () => {}; }
  }
};
plugin.apply(fakeCtx);
console.log(`Loaded ${entry.id}; registered ${registered.map(r => `${r.name}:${r.id}:order=${r.order}:component=${typeof r.component}`).join(", ")}`);
if (registered.length !== 2) throw new Error(`Expected 2 slot registrations (sidebar card + transient alerts), got ${registered.length}`);
if (registered.find(r => r.name === "sidebar.footer.action")?.id !== "tide-reminder") throw new Error("sidebar footer card slot id mismatch");
if (registered.find(r => r.name === "shell.overlay")?.id !== "tide-reminder.overlay") throw new Error("overlay slot id mismatch");
if (timers.length !== 1 || timers[0].delay !== 500) throw new Error("clock timer not installed");
for (const cleanup of cleanups) if (typeof cleanup === "function") cleanup();
console.log("Factory, dependency wiring and slot registration passed.");
