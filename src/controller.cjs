"use strict";

const { getSnapshot } = require("./engine.cjs");
const { DOCK_STYLE_IDS } = require("./options.cjs");

const STORAGE_KEY = "dsh-tide-reminder.preferences.v1";
const DEFAULT_PREFS = Object.freeze({ style: "widget", remindersEnabled: true });
const POPUP_VISIBLE_MS = 12000;

function normalizePrefs(raw) {
  const prefs = { ...DEFAULT_PREFS };
  if (raw && typeof raw === "object") {
    // Values from older builds (banner / alert / ...) migrate to the default
    // bright sidebar card. hud and widget were already valid style ids.
    if (DOCK_STYLE_IDS.includes(raw.style)) prefs.style = raw.style;
    if (typeof raw.remindersEnabled === "boolean") prefs.remindersEnabled = raw.remindersEnabled;
  }
  return prefs;
}

function loadPrefs(storage) {
  if (!storage) return { ...DEFAULT_PREFS };
  try {
    const raw = storage.getItem(STORAGE_KEY);
    return normalizePrefs(raw ? JSON.parse(raw) : null);
  } catch (_) {
    return { ...DEFAULT_PREFS };
  }
}

/**
 * Pure-ish controller shared by the sidebar status entry and the popup overlay.
 * No timers are created here: the browser integration calls tick() on a
 * disposable interval, and tests can drive it with an injected clock.
 */
class TideController {
  constructor(options = {}) {
    this.now = typeof options.now === "function" ? options.now : () => Date.now();
    this.storage = options.storage || null;
    this.visibleMs = Number.isFinite(options.visibleMs) ? options.visibleMs : POPUP_VISIBLE_MS;
    this.prefs = loadPrefs(this.storage);
    this.listeners = new Set();
    this.popup = null;
    this.popupSeq = 0;
    this.panelOpen = false;
    const initialNow = this.now();
    this.snapshot = getSnapshot(initialNow);
    // Cold start / page reload never replays a reminder for an already-current phase.
    this.lastPhase = this.snapshot.state;
    this.view = this.makeView(initialNow);
  }

  makeView(nowMs) {
    return {
      nowMs,
      snapshot: this.snapshot,
      prefs: this.prefs,
      popup: this.popup,
      panelOpen: this.panelOpen
    };
  }

  getState() {
    return this.view;
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  publish(nowMs) {
    this.view = this.makeView(nowMs);
    for (const listener of this.listeners) {
      try { listener(this.view); } catch (_) { /* a closing slot must not stop the clock */ }
    }
  }

  persist() {
    if (!this.storage) return;
    try { this.storage.setItem(STORAGE_KEY, JSON.stringify(this.prefs)); } catch (_) { /* private mode / quota */ }
  }

  tick(nowMs = this.now()) {
    const snapshot = getSnapshot(nowMs);
    const previous = this.lastPhase;
    const next = snapshot.state;
    if (next !== previous) {
      this.lastPhase = next;
      if (previous !== "unknown" && next !== "unknown" && this.prefs.remindersEnabled) {
        this.fire(next, nowMs, "transition");
      }
    }
    if (this.popup && nowMs >= this.popup.expiresAt) this.popup = null;
    this.snapshot = snapshot;
    this.publish(nowMs);
  }

  fire(phase, nowMs, kind) {
    this.popup = {
      id: ++this.popupSeq,
      phase,
      kind,
      firedAt: nowMs,
      expiresAt: nowMs + this.visibleMs
    };
  }

  setRemindersEnabled(enabled) {
    const next = !!enabled;
    if (this.prefs.remindersEnabled === next) return;
    this.prefs = { ...this.prefs, remindersEnabled: next };
    this.persist();
    this.publish(this.now());
  }

  setStyle(style) {
    if (!DOCK_STYLE_IDS.includes(style) || this.prefs.style === style) return;
    this.prefs = { ...this.prefs, style };
    this.persist();
    this.publish(this.now());
  }

  preview() {
    const nowMs = this.now();
    const snapshot = getSnapshot(nowMs);
    if (!snapshot || snapshot.state === "unknown") return false;
    this.snapshot = snapshot;
    this.fire(snapshot.state, nowMs, "preview");
    this.publish(nowMs);
    return true;
  }

  dismissPopup() {
    if (!this.popup) return;
    this.popup = null;
    this.publish(this.now());
  }

  openPanel() {
    if (this.panelOpen) return;
    this.panelOpen = true;
    this.publish(this.now());
  }

  closePanel() {
    if (!this.panelOpen) return;
    this.panelOpen = false;
    this.publish(this.now());
  }

  togglePanel() {
    this.panelOpen = !this.panelOpen;
    this.publish(this.now());
  }

  openPanelFromPopup() {
    this.popup = null;
    this.panelOpen = true;
    this.publish(this.now());
  }
}

module.exports = {
  TideController,
  STORAGE_KEY,
  DEFAULT_PREFS,
  POPUP_VISIBLE_MS,
  normalizePrefs
};
