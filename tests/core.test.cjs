"use strict";

const assert = require("node:assert/strict");
const engine = require("../src/engine.cjs");
const fs = require("node:fs");
const path = require("node:path");
const { STYLE_IDS, DOCK_STYLE_IDS, DOCK_STYLE_OPTIONS, REMINDER_POPUP_STYLE } = require("../src/options.cjs");
const { TideController, STORAGE_KEY, POPUP_VISIBLE_MS } = require("../src/controller.cjs");
const { renderPopup, renderAmbientWidget, buildPopupInfo } = require("../src/popups.cjs");
const { createNotificationSound } = require("../src/sound.cjs");

const { RULES, getSnapshot, fmtCount, fmtCompact, fmtHuman, boundaryLabel } = engine;
const at = (iso) => Date.parse(iso);
const checks = [];
function check(label, fn) {
  fn();
  checks.push(label);
  console.log(`  ✓ ${label}`);
}

console.log("1. Rule pack metadata and weekday boundaries");
check("pack covers 2026-01-01 through 2027-12-31 with official notices recorded", () => {
  assert.equal(RULES.coverageFrom, "2026-01-01");
  assert.equal(RULES.coverageTo, "2027-12-31");
  assert.equal(RULES.holidayNotices.length, 2);
  assert.match(RULES.officialPricingUrl, /^https:\/\/api-docs\.deepseek\.com\//);
});
check("Thu 2026-12-24 15:42 is afternoon peak, 14:00→18:00", () => {
  const s = getSnapshot(at("2026-12-24T15:42:00+08:00"));
  assert.equal(s.state, "peak");
  assert.equal(s.nextState, "valley");
  assert.equal(s.nextTransition, at("2026-12-24T18:00:00+08:00"));
  assert.equal(s.intervalStart, at("2026-12-24T14:00:00+08:00"));
  assert.equal(s.reasonShort, "工作日下午高峰");
});
check("09:00 and 14:00 are inclusive starts; 12:00 and 18:00 flip back to valley", () => {
  assert.equal(getSnapshot(at("2026-12-24T08:59:59+08:00")).state, "valley");
  assert.equal(getSnapshot(at("2026-12-24T09:00:00+08:00")).state, "peak");
  assert.equal(getSnapshot(at("2026-12-24T11:59:59+08:00")).state, "peak");
  assert.equal(getSnapshot(at("2026-12-24T12:00:00+08:00")).state, "valley");
  assert.equal(getSnapshot(at("2026-12-24T13:59:59+08:00")).state, "valley");
  assert.equal(getSnapshot(at("2026-12-24T14:00:00+08:00")).state, "peak");
  assert.equal(getSnapshot(at("2026-12-24T17:59:59+08:00")).state, "peak");
  assert.equal(getSnapshot(at("2026-12-24T18:00:00+08:00")).state, "valley");
});
check("lunch valley runs 12:00–14:00 and next peak is 14:00", () => {
  const s = getSnapshot(at("2026-12-24T13:00:00+08:00"));
  assert.equal(s.state, "valley");
  assert.equal(s.reasonShort, "午间谷期");
  assert.equal(s.nextTransition, at("2026-12-24T14:00:00+08:00"));
});
check("Friday 18:00 merges across the weekend into Monday 09:00", () => {
  const s = getSnapshot(at("2026-12-25T18:00:00+08:00"));
  assert.equal(s.state, "valley");
  assert.equal(s.intervalStart, at("2026-12-25T18:00:00+08:00"));
  assert.equal(s.nextTransition, at("2026-12-28T09:00:00+08:00"));
});
check("weekend is all-day valley, merged with Friday evening", () => {
  const s = getSnapshot(at("2026-12-26T10:30:00+08:00"));
  assert.equal(s.state, "valley");
  assert.equal(s.plan.kind, "weekend");
  assert.equal(s.intervalStart, at("2026-12-25T18:00:00+08:00"));
  assert.equal(s.nextTransition, at("2026-12-28T09:00:00+08:00"));
});

console.log("2. Official 2026 and 2027 holiday rules");
check("2026-10-01 National Day is all-day valley through to Oct 8 09:00", () => {
  const s = getSnapshot(at("2026-10-01T10:30:00+08:00"));
  assert.equal(s.state, "valley");
  assert.equal(s.plan.kind, "holiday");
  assert.equal(s.plan.name, "国庆节");
  assert.equal(s.intervalStart, at("2026-09-30T18:00:00+08:00"));
  assert.equal(s.nextTransition, at("2026-10-08T09:00:00+08:00"));
});
check("2027-01-01 New Year holiday is valley and bridges from Dec 31 evening to Jan 4 09:00", () => {
  const s = getSnapshot(at("2027-01-01T10:00:00+08:00"));
  assert.equal(s.state, "valley");
  assert.equal(s.plan.name, "元旦");
  assert.equal(s.intervalStart, at("2026-12-31T18:00:00+08:00"));
  assert.equal(s.nextTransition, at("2027-01-04T09:00:00+08:00"));
  assert.equal(fmtCount(s.nextTransition - s.nowMs), "71:00:00");
});
check("2027 Spring Festival Feb 5–13 is valley, next peak Mon Feb 15 09:00", () => {
  const s = getSnapshot(at("2027-02-06T10:00:00+08:00"));
  assert.equal(s.state, "valley");
  assert.equal(s.plan.name, "春节");
  assert.equal(s.intervalStart, at("2027-02-04T18:00:00+08:00"));
  assert.equal(s.nextTransition, at("2027-02-15T09:00:00+08:00"));
  assert.equal(fmtCount(at("2027-02-15T09:00:00+08:00") - s.intervalStart), "255:00:00");
});
check("2027 one-day holidays: Dragon Boat Jun 9 and Mid-Autumn Sep 15", () => {
  const a = getSnapshot(at("2027-06-09T10:00:00+08:00"));
  assert.equal(a.state, "valley");
  assert.equal(a.plan.name, "端午节");
  assert.equal(engine.getDayPlan(Math.floor(Date.UTC(2027, 5, 9) / 86400000)).kind, "holiday");
  assert.equal(getSnapshot(at("2027-06-09T18:00:00+08:00")).state, "valley");
  const b = getSnapshot(at("2027-09-15T10:00:00+08:00"));
  assert.equal(b.state, "valley");
  assert.equal(b.plan.name, "中秋节");
  assert.equal(engine.getDayPlan(Math.floor(Date.UTC(2027, 8, 15) / 86400000)).kind, "holiday");
  assert.equal(getSnapshot(at("2027-09-16T09:00:00+08:00")).state, "peak");
});
check("2027 Qingming Apr 3–5, Labor May 1–5, National Day Oct 1–7", () => {
  for (const iso of [
    "2027-04-03T10:00:00+08:00", "2027-04-05T15:00:00+08:00",
    "2027-05-01T10:00:00+08:00", "2027-05-05T15:00:00+08:00",
    "2027-10-01T10:00:00+08:00", "2027-10-07T15:00:00+08:00"
  ]) assert.equal(getSnapshot(at(iso)).state, "valley", iso);
  assert.equal(getSnapshot(at("2027-05-06T09:00:00+08:00")).state, "peak");
  assert.equal(getSnapshot(at("2027-10-08T09:00:00+08:00")).state, "peak");
});
check("weekend make-up workdays stay valley: 2027-01-31, 2027-02-14, 2027-10-09", () => {
  for (const iso of ["2027-01-31T10:00:00+08:00", "2027-02-14T10:00:00+08:00", "2027-10-09T10:00:00+08:00"]) {
    const s = getSnapshot(at(iso));
    assert.equal(s.state, "valley", iso);
    assert.equal(s.plan.kind, "weekend", iso);
  }
});
check("outside rule coverage returns unknown instead of guessing", () => {
  const s = getSnapshot(at("2028-01-03T10:00:00+08:00"));
  assert.equal(s.state, "unknown");
  assert.equal(s.nextTransition, null);
  assert.match(s.why, /覆盖到 2027-12-31/);
  const before = getSnapshot(at("2025-12-31T10:00:00+08:00"));
  assert.equal(before.state, "unknown");
  assert.match(before.why, /从 2026-01-01 才开始/);
});
check("end of coverage marks dangling valley transition as unknown next", () => {
  const s = getSnapshot(at("2027-12-31T19:00:00+08:00"));
  assert.equal(s.state, "valley");
  assert.equal(s.nextTransition, null);
  assert.equal(s.dangling, true);
});
check("08:00–09:00 and after 18:00 classify as weekday valley with specific reasons", () => {
  assert.equal(getSnapshot(at("2026-12-24T08:00:00+08:00")).reasonShort, "工作日早间谷期");
  assert.equal(getSnapshot(at("2026-12-24T19:00:00+08:00")).reasonShort, "工作日晚间谷期");
});

console.log("3. Formatting");
check("countdown formatting, compact form and long holiday hours", () => {
  assert.equal(fmtCount(2 * 3600000 + 18 * 60000), "02:18:00");
  assert.equal(fmtCount(255 * 3600000), "255:00:00");
  assert.equal(fmtCount(1000), "00:00:01");
  assert.equal(fmtCount(0), "00:00:00");
  assert.equal(fmtCompact(2 * 3600000 + 18 * 60000), "02:18");
  assert.equal(fmtCompact(63 * 3600000), "2天 15:00");
  assert.equal(fmtCompact(42000), "42 秒");
  assert.equal(fmtHuman(2 * 3600000 + 18 * 60000), "2 小时 18 分");
  assert.equal(fmtHuman(3600000), "1 小时");
  assert.equal(fmtHuman(255 * 3600000), "10 天 15 小时");
});
check("boundary labels say today, tomorrow, weekday and explicit date at the right distance", () => {
  const ref = at("2026-12-24T15:42:00+08:00");
  assert.equal(boundaryLabel(at("2026-12-24T18:00:00+08:00"), ref), "18:00");
  assert.equal(boundaryLabel(at("2026-12-25T09:00:00+08:00"), ref), "明天 09:00");
  assert.equal(boundaryLabel(at("2026-12-26T09:00:00+08:00"), ref), "周六 09:00");
  assert.equal(boundaryLabel(at("2027-01-04T09:00:00+08:00"), ref), "1月4日 09:00");
  assert.equal(boundaryLabel(at("2026-12-24T14:00:00+08:00"), ref), "14:00");
  assert.equal(boundaryLabel(at("2026-12-23T18:00:00+08:00"), ref), "昨天 18:00");
});
check("Asia/Shanghai evaluation is independent of the host clock timezone", () => {
  assert.equal(engine.beijingParts(at("2026-12-24T01:00:00-05:00")).hour, 14);
  assert.equal(getSnapshot(at("2026-12-24T01:00:00-05:00")).state, "peak");
});

console.log("4. Controller transition reminders");
class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(key) { return this.map.has(key) ? this.map.get(key) : null; }
  setItem(key, value) { this.map.set(key, String(value)); }
}
function makeController(iso, storage = new MemoryStorage(), visibleMs) {
  let now = at(iso);
  const c = new TideController({ now: () => now, storage, visibleMs });
  return { c, setNow: t => { now = t; } };
}
check("defaults are the bright widget sidebar card with reminders enabled", () => {
  const { c } = makeController("2026-12-24T11:59:30+08:00");
  assert.deepEqual(DOCK_STYLE_IDS, ["widget", "hud"]);
  assert.deepEqual(DOCK_STYLE_OPTIONS.map(option => option.name), ["精致HuD", "简约HuD"]);
  assert.deepEqual(c.getState().prefs, { style: "widget", remindersEnabled: true });
  assert.equal(c.getState().popup, null);
});
check("cold start inside a phase does not replay a reminder", () => {
  const { c, setNow } = makeController("2026-12-24T12:00:05+08:00");
  setNow(at("2026-12-24T12:00:06+08:00"));
  c.tick();
  assert.equal(c.getState().popup, null);
});
check("peak→valley boundary fires exactly once with valley phase", () => {
  const { c, setNow } = makeController("2026-12-24T11:59:30+08:00");
  setNow(at("2026-12-24T11:59:59+08:00"));
  c.tick();
  assert.equal(c.getState().popup, null);
  setNow(at("2026-12-24T12:00:00+08:00"));
  c.tick();
  const p = c.getState().popup;
  assert.equal(p.phase, "valley");
  assert.equal(p.kind, "transition");
  assert.equal(p.firedAt, at("2026-12-24T12:00:00+08:00"));
  c.tick(at("2026-12-24T12:00:01+08:00"));
  c.tick(at("2026-12-24T12:00:02+08:00"));
  assert.equal(c.getState().popup.id, p.id);
});
check("valley→peak boundary fires once with peak phase and afternoon copy", () => {
  const { c, setNow } = makeController("2026-12-24T13:59:59+08:00");
  setNow(at("2026-12-24T14:00:00+08:00"));
  c.tick();
  assert.equal(c.getState().popup.phase, "peak");
  assert.equal(c.getState().snapshot.state, "peak");
  setNow(at("2026-12-24T14:00:01+08:00"));
  c.tick();
  assert.equal(c.getState().popup.phase, "peak");
});
check("popup auto-expires after visible duration; dismissal is immediate", () => {
  const { c, setNow } = makeController("2026-12-24T13:59:59+08:00", new MemoryStorage(), 5000);
  setNow(at("2026-12-24T14:00:00+08:00")); c.tick();
  assert.ok(c.getState().popup);
  setNow(at("2026-12-24T14:00:04+08:00")); c.tick();
  assert.ok(c.getState().popup);
  setNow(at("2026-12-24T14:00:05+08:00")); c.tick();
  assert.equal(c.getState().popup, null);
  c.preview();
  assert.ok(c.getState().popup);
  c.dismissPopup();
  assert.equal(c.getState().popup, null);
  assert.equal(POPUP_VISIBLE_MS, 12000);
});
check("disabled transition reminders never fire, but explicit preview still works", () => {
  const { c, setNow } = makeController("2026-12-24T11:59:59+08:00");
  c.setRemindersEnabled(false);
  setNow(at("2026-12-24T12:00:00+08:00")); c.tick();
  assert.equal(c.getState().popup, null);
  assert.equal(c.preview(), true);
  assert.equal(c.getState().popup.kind, "preview");
  assert.equal(c.getState().popup.phase, "valley");
});
check("preview uses the selected style and never changes the real phase", () => {
  const { c, setNow } = makeController("2026-12-24T15:42:00+08:00");
  c.setStyle("hud");
  assert.equal(c.preview(), true);
  assert.equal(c.getState().snapshot.state, "peak");
  assert.equal(c.getState().prefs.style, "hud");
  assert.equal(c.getState().popup.phase, "peak");
  c.dismissPopup();
  c.setStyle("not-a-style");
  assert.equal(c.getState().prefs.style, "hud");
  assert.equal(c.preview(), true);
});
check("sleep or long timer stall shows only the latest state once", () => {
  const { c, setNow } = makeController("2026-12-24T11:59:00+08:00");
  setNow(at("2026-12-24T18:01:00+08:00")); c.tick();
  assert.equal(c.getState().popup.phase, "valley");
  assert.equal(c.getState().popup.kind, "transition");
  const firstId = c.getState().popup.id;
  setNow(at("2026-12-24T18:01:01+08:00")); c.tick();
  assert.equal(c.getState().popup.id, firstId);
});
check("reminders stopped after a boundary: re-enabling later does not back-fire", () => {
  const { c, setNow } = makeController("2026-12-24T11:59:59+08:00");
  c.setRemindersEnabled(false);
  setNow(at("2026-12-24T12:00:00+08:00")); c.tick();
  c.setRemindersEnabled(true);
  setNow(at("2026-12-24T12:00:01+08:00")); c.tick();
  assert.equal(c.getState().popup, null);
});
check("preferences persist to localStorage-compatible storage and normalize bad values", () => {
  const storage = new MemoryStorage();
  const a = makeController("2026-12-24T15:42:00+08:00", storage);
  a.c.setStyle("widget");
  a.c.setRemindersEnabled(false);
  const saved = JSON.parse(storage.getItem(STORAGE_KEY));
  assert.deepEqual(saved, { style: "widget", remindersEnabled: false });
  const b = makeController("2026-12-24T15:42:00+08:00", storage);
  assert.deepEqual(b.c.getState().prefs, { style: "widget", remindersEnabled: false });
  storage.setItem(STORAGE_KEY, JSON.stringify({ style: "unknown", remindersEnabled: "yes" }));
  const c = makeController("2026-12-24T15:42:00+08:00", storage);
  assert.deepEqual(c.c.getState().prefs, { style: "widget", remindersEnabled: true });
  storage.setItem(STORAGE_KEY, "{broken");
  assert.deepEqual(makeController("2026-12-24T15:42:00+08:00", storage).c.getState().prefs, { style: "widget", remindersEnabled: true });
});
check("settings accept only widget and hud; old popup-only styles migrate to widget", () => {
  const storage = new MemoryStorage();
  const { c } = makeController("2026-12-24T15:42:00+08:00", storage);
  c.setStyle("hud");
  assert.equal(c.getState().prefs.style, "hud");
  c.setStyle("widget");
  assert.equal(c.getState().prefs.style, "widget");
  for (const old of ["banner", "alert", "capsule", "live", "popover", "sheet", "nope"]) {
    c.setStyle(old);
    assert.equal(c.getState().prefs.style, "widget", old);
    storage.setItem(STORAGE_KEY, JSON.stringify({ style: old, remindersEnabled: true }));
    assert.equal(makeController("2026-12-24T15:42:00+08:00", storage).c.getState().prefs.style, "widget", old);
  }
  storage.setItem(STORAGE_KEY, JSON.stringify({ style: "hud", remindersEnabled: true }));
  assert.equal(makeController("2026-12-24T15:42:00+08:00", storage).c.getState().prefs.style, "hud");
});
check("unknown rule coverage never fires and preview refuses; expiry to unknown is quiet", () => {
  const late = makeController("2028-01-03T10:00:00+08:00");
  assert.equal(late.c.getState().snapshot.state, "unknown");
  assert.equal(late.c.preview(), false);
  assert.equal(late.c.getState().popup, null);
  const edge = makeController("2027-12-31T17:59:59+08:00");
  edge.setNow(at("2027-12-31T18:00:00+08:00")); edge.c.tick();
  assert.equal(edge.c.getState().popup.phase, "valley");
  edge.c.dismissPopup();
  edge.setNow(at("2028-01-01T00:00:00+08:00")); edge.c.tick();
  assert.equal(edge.c.getState().popup, null);
});
check("settings panel open/close, outside popup details action, and subscriber cleanup", () => {
  const { c } = makeController("2026-12-24T15:42:00+08:00");
  let calls = 0;
  const unsubscribe = c.subscribe(() => { calls++; });
  c.openPanel(); c.openPanel(); assert.equal(c.getState().panelOpen, true);
  c.togglePanel(); assert.equal(c.getState().panelOpen, false);
  c.preview(); c.openPanelFromPopup();
  assert.equal(c.getState().panelOpen, true);
  assert.equal(c.getState().popup, null);
  c.closePanel(); assert.equal(c.getState().panelOpen, false);
  assert.ok(calls >= 5);
  unsubscribe();
  const before = calls;
  c.togglePanel();
  assert.equal(calls, before);
});

console.log("5. All eight popup templates render real phase data");
for (const phase of ["valley", "peak"]) {
  const now = at(phase === "peak" ? "2026-12-24T15:42:00+08:00" : "2026-12-24T13:00:00+08:00");
  const snap = getSnapshot(now);
  for (const style of STYLE_IDS) {
    check(`${style} × ${phase} includes live state, price factor and countdown without placeholders`, () => {
      const rendered = renderPopup(style, snap);
      assert.equal(rendered.style, style);
      assert.ok(rendered.html.startsWith(`<div class="popup pop-`));
      assert.ok(rendered.html.includes(`data-popup="${style}"`));
      assert.ok(rendered.html.includes(`data-phase="${phase}"`));
      assert.ok(rendered.html.includes(phase === "peak" ? "峰期" : "谷期"));
      if (["banner", "alert", "popover", "sheet"].includes(style)) {
        assert.ok(rendered.html.includes(phase === "peak" ? "2 倍" : "5 折"), style);
      }
      assert.ok(rendered.html.includes(phase === "peak" ? "02:18:00" : "01:00:00"));
      assert.ok(!/undefined|NaN|null/.test(rendered.html), rendered.html.slice(0, 300));
      if (style === "banner" || style === "capsule") assert.ok(rendered.html.includes('class="pop-close"'));
      if (style === "alert" || style === "popover") assert.ok(rendered.html.includes("data-dismiss"));
      if (style === "sheet") assert.ok(rendered.html.includes("知道了"));
      if (style === "live" || style === "widget" || style === "hud") assert.ok(!rendered.html.includes("pop-close"));
    });
  }
}
check("holiday preview keeps a three-digit hour countdown marked for compact styling", () => {
  const snap = getSnapshot(at("2027-02-06T10:00:00+08:00"));
  const info = buildPopupInfo(snap);
  assert.equal(info.at, "2月15日 09:00");
  assert.ok(info.count.length > 8);
  for (const style of STYLE_IDS) {
    const html = renderPopup(style, snap).html;
    assert.ok(html.includes("tide-count is-long"), style);
    assert.ok(html.includes(info.count), style);
  }
});
check("unknown snapshot produces no popup", () => {
  assert.equal(renderPopup("banner", getSnapshot(at("2028-01-03T10:00:00+08:00"))), null);
});
check("persistent sidebar widget card reuses the real data without alert-live semantics", () => {
  for (const iso of ["2026-12-26T17:37:00+08:00", "2026-12-24T15:42:00+08:00"]) {
    const snap = getSnapshot(at(iso));
    const dock = renderAmbientWidget(snap);
    const expected = snap.state === "valley" ? "谷期" : "峰期";
    assert.equal(dock.style, "widget");
    assert.equal(dock.unknown, false);
    assert.ok(dock.html.includes('pop-widget tide-sidebar-widget"'));
    assert.ok(dock.html.includes('role="group"'));
    assert.ok(!dock.html.includes('role="alert"'));
    assert.ok(dock.html.includes(expected));
    assert.ok(dock.html.includes(`data-phase="${snap.state}"`));
    assert.ok(dock.html.includes(fmtCount(engine.remainingUntil(snap, snap.nextTransition))));
    assert.ok(!/NaN|undefined/.test(dock.html));
  }
});
check("persistent sidebar card can render as hud with live green / orange countdown", () => {
  for (const [iso, expected, cssClass] of [["2026-12-26T17:37:00+08:00", "谷期", "tide-sidebar-hud"], ["2026-12-24T15:42:00+08:00", "峰期", "tide-sidebar-hud"]]) {
    const snap = getSnapshot(at(iso));
    const dock = renderAmbientWidget(snap, "hud");
    assert.equal(dock.style, "hud");
    assert.equal(dock.unknown, false);
    assert.ok(dock.html.includes(cssClass));
    assert.ok(dock.html.includes('pop-hud'));
    assert.ok(dock.html.includes(expected));
    assert.ok(dock.html.includes(`data-phase="${snap.state}"`));
    assert.ok(dock.html.includes(fmtCount(engine.remainingUntil(snap, snap.nextTransition))));
    assert.ok(dock.html.includes("hud-fill"));
    assert.ok(dock.html.includes('role="group"'));
    assert.ok(!dock.html.includes('role="alert"'));
    assert.ok(!/NaN|undefined/.test(dock.html));
  }
  // Unknown / unsupported dock styles fall back to the widget card.
  const snap = getSnapshot(at("2026-12-24T15:42:00+08:00"));
  assert.equal(renderAmbientWidget(snap, "banner").style, "widget");
});
check("persistent widget outside rule coverage becomes a neutral update notice", () => {
  const dock = renderAmbientWidget(getSnapshot(at("2028-01-03T10:00:00+08:00")));
  assert.equal(dock.unknown, true);
  assert.ok(dock.html.includes("tide-sidebar-widget-card is-unknown"));
  assert.ok(dock.html.includes("规则待更新"));
  assert.ok(!dock.html.includes("data-phase"));
  assert.equal(renderAmbientWidget(null), null);
});
check("hud outside rule coverage stays visible as a dark neutral update notice", () => {
  const dock = renderAmbientWidget(getSnapshot(at("2028-01-03T10:00:00+08:00")), "hud");
  assert.equal(dock.unknown, true);
  assert.equal(dock.style, "hud");
  assert.ok(dock.html.includes("tide-sidebar-hud is-unknown"));
  assert.ok(dock.html.includes("规则待更新"));
  assert.ok(!dock.html.includes("data-phase"));
});

console.log("6. Transition popup is independent of the persistent card");
check("widget / hud selection never replaces the transition reminder banner", () => {
  assert.equal(REMINDER_POPUP_STYLE, "banner");
  for (const dockStyle of DOCK_STYLE_IDS) {
    const { c, setNow } = makeController("2026-12-24T13:59:59+08:00");
    c.setStyle(dockStyle);
    setNow(at("2026-12-24T14:00:00+08:00"));
    c.tick();
    const snap = c.getState().snapshot;
    assert.equal(c.getState().popup.kind, "transition");
    const popup = renderPopup(REMINDER_POPUP_STYLE, snap);
    const dock = renderAmbientWidget(snap, c.getState().prefs.style);
    assert.equal(popup.style, "banner");
    assert.equal(dock.style, dockStyle);
    assert.ok(popup.html.includes("pop-banner"));
    assert.ok(popup.html.includes("峰期"));
    assert.ok(popup.html.includes("。 <br>") === false, "no stray whitespace before the deliberate line break");
    assert.ok(popup.html.includes("。<br>距下次"), "body breaks before the next-phase countdown sentence");
    if (dockStyle === "widget") assert.ok(dock.html.includes("pop-widget"));
    else assert.ok(dock.html.includes("pop-hud"));
  }
});
check("reminder banner clears the Windows title-bar controls at its default position", () => {
  const css = fs.readFileSync(path.resolve(__dirname, "..", "src", "plugin.css"), "utf8");
  const rule = css.match(/\.tide-pos-banner\s*\{([^}]+)\}/);
  assert.ok(rule, "banner placement rule exists");
  const top = Number(rule[1].match(/\btop:\s*(\d+)px/)[1]);
  assert.ok(top >= 48, `top offset ${top}px should clear a 32px title bar with margin`);
  assert.match(rule[1], /right:\s*20px/);
});
check("reminder banner is emerald for valley and amber for peak, with matching iconography", () => {
  const css = fs.readFileSync(path.resolve(__dirname, "..", "src", "plugin.css"), "utf8");
  const valley = css.match(/\.tide-pos-banner \.pop-banner\[data-phase="valley"\]\s*\{([^}]+)\}/);
  const peak = css.match(/\.tide-pos-banner \.pop-banner\[data-phase="peak"\]\s*\{([^}]+)\}/);
  assert.ok(valley && peak, "both phase color blocks exist");
  assert.match(valley[1], /background:\s*var\(--valley-fill\)/);
  assert.match(valley[1], /color:\s*var\(--valley-glyph\)/);
  assert.match(peak[1], /background:\s*var\(--peak-fill\)/);
  assert.match(peak[1], /color:\s*var\(--peak-glyph\)/);
  assert.notEqual(valley[1], peak[1]);
  const rainy = getSnapshot(at("2026-12-24T13:00:00+08:00"));
  const busy = getSnapshot(at("2026-12-24T15:42:00+08:00"));
  assert.ok(renderPopup("banner", rainy).html.includes('<use href="#i-wave"/>'));
  assert.ok(renderPopup("banner", busy).html.includes('<use href="#i-sun"/>'));
});
check("banner and icon drop strictly top-to-bottom, deform like jelly, and retract straight up", () => {
  const css = fs.readFileSync(path.resolve(__dirname, "..", "src", "plugin.css"), "utf8");
  assert.match(css, /@keyframes tide-banner-enter/);
  assert.match(css, /@keyframes tide-banner-leave/);
  assert.match(css, /@keyframes tide-banner-icon-jelly-in/);
  assert.match(css, /@keyframes tide-banner-icon-jelly-out/);
  assert.match(css, /@keyframes tide-banner-dot-in/);
  assert.match(css, /\.tide-pos-banner\s*\{[^}]*transform-origin:\s*top center[^}]*animation:\s*tide-banner-enter\s+\.62s\s+linear/);
  assert.match(css, /\.tide-pos-banner\.is-leaving\s*\{[^}]*animation:\s*tide-banner-leave\s+\.38s\s+linear/);
  const bannerIn = css.match(/@keyframes tide-banner-enter\s*\{([\s\S]+?)\n\}/)[1];
  assert.match(bannerIn, /translate3d\(0,\s*-22px,\s*0\)[^}]*scale\(\.95,\s*\.9\)/, "card starts above, stretched tall");
  assert.match(bannerIn, /translate3d\(0,\s*4px,\s*0\)[^}]*scale\(1\.014,\s*\.975\)/, "card overshoots down and squashes");
  assert.match(bannerIn, /translate3d\(0,\s*-3px,\s*0\)[^}]*scale\(\.991,\s*1\.014\)/, "card rebounds upward");
  assert.match(bannerIn, /translate3d\(0,\s*1\.4px,\s*0\)/, "and damps");
  assert.doesNotMatch(bannerIn, /translateX|filter:/, "compositor-friendly transform only: no horizontal travel or blur");
  for (const [, x] of bannerIn.matchAll(/translate3d\(([^,]+),/g)) assert.equal(x.trim(), "0", "zero X component");
  assert.ok((bannerIn.match(/animation-timing-function:/g) || []).length >= 5, "per-segment easing avoids velocity snaps");
  const bannerOut = css.match(/@keyframes tide-banner-leave\s*\{([\s\S]+?)\n\}/)[1];
  assert.match(bannerOut, /translate3d\(0,\s*4px,\s*0\)[^}]*scale\(1\.01,\s*\.98\)/, "crouches before launch");
  assert.match(bannerOut, /translate3d\(0,\s*-62px,\s*0\)/, "retracts toward the top along the same vertical route");
  assert.doesNotMatch(bannerOut, /translateX|filter:/, "no horizontal exit or blur");
  for (const [, x] of bannerOut.matchAll(/translate3d\(([^,]+),/g)) assert.equal(x.trim(), "0", "zero X component");
  const iconIn = css.match(/@keyframes tide-banner-icon-jelly-in\s*\{([\s\S]+?)\n\}/)[1];
  assert.match(iconIn, /translate3d\(0,\s*-38px,\s*0\)/, "starts above the card");
  assert.match(iconIn, /translate3d\(0,\s*6px,\s*0\)[^}]*scale\(1\.16,\s*\.82\)/, "lands with exaggerated squash");
  assert.match(iconIn, /translate3d\(0,\s*-8px,\s*0\)[^}]*scale\(\.88,\s*1\.14\)/, "springs back and stretches");
  assert.match(iconIn, /translate3d\(0,\s*4px,\s*0\)[^}]*scale\(1\.085,\s*\.92\)/, "second damped bounce deforms the tile again");
  assert.match(iconIn, /scale\(1\.02,\s*\.985\)/, "settles after damping");
  assert.doesNotMatch(iconIn, /translateX|rotate|filter:/, "icon moves and deforms only via transform");
  for (const [, x] of iconIn.matchAll(/translate3d\(([^,]+),/g)) assert.equal(x.trim(), "0", "icon stays on the vertical axis");
  assert.ok((iconIn.match(/animation-timing-function:/g) || []).length >= 5, "gradually damped spring segments");
  const iconOut = css.match(/@keyframes tide-banner-icon-jelly-out\s*\{([\s\S]+?)\n\}/)[1];
  assert.match(iconOut, /translate3d\(0,\s*4px,\s*0\)[^}]*scale\(1\.14,\s*\.86\)/, "crouches with jelly squash");
  assert.match(iconOut, /translate3d\(0,\s*-7px,\s*0\)[^}]*scale\(\.88,\s*1\.15\)/, "launches upward stretched");
  assert.match(iconOut, /translate3d\(0,\s*-25px,\s*0\)/);
  assert.match(iconOut, /translate3d\(0,\s*-44px,\s*0\)[^}]*scale\(\.64,\s*\.78\)/);
  assert.match(iconOut, /opacity:\s*0[^}]*translate3d\(0,\s*-44px,\s*0\)/, "ends hidden above along the same vertical track");
  assert.doesNotMatch(iconOut, /translateX|filter:/, "retraction stays on the vertical route without blur");
  for (const [, x] of iconOut.matchAll(/translate3d\(([^,]+),/g)) assert.equal(x.trim(), "0", "zero X component");
  assert.match(css, /\.tide-pos-banner \.pop-banner \.app-icon\s*\{[^}]*animation:\s*tide-banner-icon-jelly-in\s+\.88s\s+linear/);
  assert.match(css, /\.tide-pos-banner\.is-leaving \.pop-banner \.app-icon\s*\{[^}]*animation:\s*tide-banner-icon-jelly-out\s+\.4s\s+linear/);
  assert.match(css, /prefers-reduced-motion:\s*reduce[^}]*tide-pos-banner/);
});
check("reminder animation avoids per-frame blur and backdrop re-rasterization", () => {
  const css = fs.readFileSync(path.resolve(__dirname, "..", "src", "plugin.css"), "utf8");
  for (const name of ["tide-banner-enter", "tide-banner-leave", "tide-banner-icon-jelly-in", "tide-banner-icon-jelly-out"]) {
    const body = css.match(new RegExp(`@keyframes ${name}\\s*\\{([\\s\\S]+?)\\n\\}`))[1];
    assert.doesNotMatch(body, /\bfilter\s*:/, `${name} animates no filter`);
  }
  const banner = css.match(/\.tide-pos-banner \.pop-banner\s*\{([^}]+)\}/)[1];
  assert.match(banner, /backdrop-filter:\s*none/);
  assert.match(banner, /transition:\s*transform\b/);
  assert.doesNotMatch(banner, /box-shadow/);
  assert.doesNotMatch(banner, /(?:^|[\s;{])(?:-webkit-)?filter\s*:/);
  assert.match(css, /\.tide-pos-banner\s*\{[^}]*will-change:\s*transform,\s*opacity/);
  assert.match(css, /\.tide-pos-banner \.pop-banner \.app-icon\s*\{[^}]*will-change:\s*transform,\s*opacity/);
});
check("reminder popup keeps its DOM and animations across ticks; only countdown text is patched", () => {
  const source = fs.readFileSync(path.resolve(__dirname, "..", "src", "client.template.js"), "utf8");
  const start = source.indexOf("function TideOverlayPopup(props)");
  const end = source.indexOf("ctx.effect(() => {", start);
  const component = source.slice(start, end);
  assert.match(component, /cacheRef\.current\.id !== popup\.id/, "HTML is cached by popup id");
  assert.match(component, /querySelector\("\.banner-body \.num"\)/, "only the countdown node is updated");
  assert.match(component, /num\.classList\.toggle\("is-long", long\)/);
  assert.ok((component.match(/renderPopup\(/g) || []).length === 1, "template materialized only for a new popup");
  assert.match(component, /exitTimerRef\.current = window\.setTimeout/);
  assert.match(component, /\}, POPUP_EXIT_MS\);/);
  assert.match(component, /is-leaving/);
  assert.match(source, /const POPUP_EXIT_MS = 460;/);
});
check("preview triggers the transition-style banner for the current phase while card stays as chosen", () => {
  const { c } = makeController("2026-12-26T17:37:00+08:00");
  c.setStyle("hud");
  assert.equal(c.getState().prefs.style, "hud");
  assert.equal(c.preview(), true);
  assert.equal(c.getState().popup.kind, "preview");
  assert.equal(c.getState().popup.phase, "valley");
  const snap = c.getState().snapshot;
  const popup = renderPopup(REMINDER_POPUP_STYLE, snap);
  assert.equal(popup.style, "banner");
  assert.ok(popup.html.includes("谷期"));
  assert.ok(popup.html.includes('class="pop-close"'));
  assert.equal(renderAmbientWidget(snap, c.getState().prefs.style).style, "hud");
});

console.log("7. Reminder chime (Web Audio, graceful fallback)");
class FakeAudioParam {
  constructor() { this.value = 0; this.calls = []; }
  setValueAtTime(value, time) { this.calls.push(["set", value, time]); }
  exponentialRampToValueAtTime(value, time) { this.calls.push(["ramp", value, time]); }
}
class FakeAudioContext {
  constructor() {
    this.state = "suspended";
    this.currentTime = 2;
    this.destination = {};
    this.gains = [];
    this.oscillators = [];
    this.resumeCalls = 0;
    this.closeCalls = 0;
    FakeAudioContext.latest = this;
  }
  createGain() { const gain = new FakeAudioParam(); const node = { gain, connect() {}, disconnect() {} }; this.gains.push(node); return node; }
  createOscillator() {
    const node = { type: "", frequency: new FakeAudioParam(), startedAt: null, stoppedAt: null, connect() {} };
    node.start = time => { node.startedAt = time; };
    node.stop = time => { node.stoppedAt = time; };
    this.oscillators.push(node);
    return node;
  }
  resume() { this.resumeCalls++; this.state = "running"; return Promise.resolve(); }
  close() { this.closeCalls++; this.state = "closed"; return Promise.resolve(); }
}
check("missing Web Audio is a silent false, never an exception", () => {
  const sound = createNotificationSound({});
  assert.equal(sound.prime(), false);
  assert.equal(sound.play(), false);
  sound.dispose();
});
check("prime unlocks one AudioContext and play schedules a soft multi-note chime", () => {
  const sound = createNotificationSound({ AudioContext: FakeAudioContext });
  assert.equal(sound.prime(), true);
  const ctx = FakeAudioContext.latest;
  assert.equal(ctx.resumeCalls, 1);
  assert.equal(sound.play(), true);
  assert.equal(sound.play(), true);
  assert.equal(FakeAudioContext.latest, ctx, "one shared context");
  assert.equal(ctx.oscillators.length, 12, "two plays × three notes × fundamental + overtone");
  assert.equal(ctx.gains[0].gain.value, 0.38, "master level");
  sound.dispose();
  assert.equal(ctx.closeCalls, 1);
  assert.equal(sound.play(), true, "a later reminder can create a fresh context after disposal");
  assert.notEqual(FakeAudioContext.latest, ctx);
});
check("chime envelope uses finite positive times and stops every oscillator", () => {
  const sound = createNotificationSound({ AudioContext: FakeAudioContext });
  sound.prime();
  sound.play();
  const ctx = FakeAudioContext.latest;
  assert.equal(ctx.state, "running");
  assert.equal(ctx.oscillators.length, 6);
  const fundamentals = ctx.oscillators.filter((_, index) => index % 2 === 0);
  assert.deepEqual(fundamentals.map(note => note.frequency.calls[0][1]), [1318.51, 1567.98, 1975.53]);
  assert.ok(fundamentals[0].startedAt < fundamentals[1].startedAt);
  assert.ok(fundamentals[1].startedAt < fundamentals[2].startedAt);
  for (const note of ctx.oscillators) {
    assert.ok(Number.isFinite(note.startedAt) && note.startedAt > ctx.currentTime);
    assert.ok(Number.isFinite(note.stoppedAt) && note.stoppedAt > note.startedAt);
    assert.equal(note.type, "sine");
  }
  for (const node of ctx.gains.slice(1)) {
    const ramps = node.gain.calls.filter(call => call[0] === "ramp");
    assert.ok(ramps.length >= 2);
    for (const [, value, time] of ramps) {
      assert.ok(Number.isFinite(value) && value > 0);
      assert.ok(Number.isFinite(time));
    }
  }
  sound.dispose();
});

console.log(`\nAll ${checks.length} core checks passed.`);
