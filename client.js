window.__ModuleLoader__.load({
  id: "@local/dsh-tide-reminder",
  factory(require) {
    const React = require("react");
    const h = React.createElement;
    const { useState, useEffect, useLayoutEffect, useRef } = React;

    /* __ENGINE_MODULE__ */
    const engineModule = (() => {
      const module = { exports: {} };
      const exports = module.exports;
      "use strict";

/* ==========================================================================
   DeepSeek API peak / off-peak clock
   Rules are evaluated in Asia/Shanghai (UTC+8 all year; China has no DST).
   Pure local computation: no network, no account data, no model calls.
   ========================================================================== */

const DAY_MS = 86400000;
const TZ_OFFSET = 8 * 3600000;
const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

function pad(n) {
  return String(n).padStart(2, "0");
}
function civilDay(y, m, d) {
  return Math.floor(Date.UTC(y, m - 1, d) / DAY_MS);
}
function dateKeyFromCivil(day) {
  const d = new Date(day * DAY_MS);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}
function ymdFromCivil(day) {
  const d = new Date(day * DAY_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), wd: d.getUTCDay() };
}

// Official holiday arrangement notices (mainland China):
// 2026: https://www.gov.cn/zhengce/content/202511/content_7047090.htm
// 2027: https://www.gov.cn/zhengce/content/202611/content_7085101.htm
// The pricing documentation says peak hours are Monday-Friday excluding Chinese
// public holidays; weekends (including adjusted working weekends) are off-peak.
const HOLIDAY_RANGES = [
  ["2026-01-01", "2026-01-03", "元旦"],
  ["2026-02-15", "2026-02-23", "春节"],
  ["2026-04-04", "2026-04-06", "清明节"],
  ["2026-05-01", "2026-05-05", "劳动节"],
  ["2026-06-19", "2026-06-21", "端午节"],
  ["2026-09-25", "2026-09-27", "中秋节"],
  ["2026-10-01", "2026-10-07", "国庆节"],
  ["2027-01-01", "2027-01-03", "元旦"],
  ["2027-02-05", "2027-02-13", "春节"],
  ["2027-04-03", "2027-04-05", "清明节"],
  ["2027-05-01", "2027-05-05", "劳动节"],
  ["2027-06-09", "2027-06-09", "端午节"],
  ["2027-09-15", "2027-09-15", "中秋节"],
  ["2027-10-01", "2027-10-07", "国庆节"]
];

function buildHolidayMap() {
  const holidays = {};
  for (const [from, to, name] of HOLIDAY_RANGES) {
    const [fy, fm, fd] = from.split("-").map(Number);
    const [ty, tm, td] = to.split("-").map(Number);
    for (let d = civilDay(fy, fm, fd); d <= civilDay(ty, tm, td); d++) {
      holidays[dateKeyFromCivil(d)] = name;
    }
  }
  return holidays;
}

const RULES = Object.freeze({
  id: "2026.12-r2",
  updatedAt: "2026-12-26",
  coverageFrom: "2026-01-01",
  coverageTo: "2027-12-31",
  fromDay: civilDay(2026, 1, 1),
  toDay: civilDay(2027, 12, 31),
  holidays: buildHolidayMap(),
  officialPricingUrl: "https://api-docs.deepseek.com/zh-cn/quick_start/pricing/",
  holidayNotices: [
    "https://www.gov.cn/zhengce/content/202511/content_7047090.htm",
    "https://www.gov.cn/zhengce/content/202611/content_7085101.htm"
  ]
});

function stateName(state) {
  if (state === "peak") return "峰期";
  if (state === "valley") return "谷期";
  return "规则待更新";
}
function officialName(state) {
  if (state === "peak") return "高峰时段";
  if (state === "valley") return "空闲时段";
  return "规则范围之外";
}
function opposite(state) {
  return state === "peak" ? "valley" : "peak";
}

function beijingParts(ms) {
  const shifted = new Date(ms + TZ_OFFSET);
  return {
    dayIndex: Math.floor((ms + TZ_OFFSET) / DAY_MS),
    y: shifted.getUTCFullYear(),
    m: shifted.getUTCMonth() + 1,
    d: shifted.getUTCDate(),
    wd: shifted.getUTCDay(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
    ms: shifted.getUTCMilliseconds()
  };
}
function keyOf(p) {
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}

const planCache = new Map();
function getDayPlan(dayIndex) {
  if (planCache.has(dayIndex)) return planCache.get(dayIndex);
  if (dayIndex < RULES.fromDay || dayIndex > RULES.toDay) {
    planCache.set(dayIndex, null);
    return null;
  }
  const date = ymdFromCivil(dayIndex);
  const key = dateKeyFromCivil(dayIndex);
  const base = dayIndex * DAY_MS - TZ_OFFSET;
  const make = (s, e, state, short, why) => ({
    state,
    startMin: s,
    endMin: e,
    startMs: base + s * 60000,
    endMs: base + e * 60000,
    short,
    why
  });
  let plan;
  const holiday = RULES.holidays[key];
  if (holiday) {
    plan = {
      kind: "holiday",
      name: holiday,
      label: `${date.m}月${date.d}日 · ${holiday}假期`,
      segments: [make(0, 1440, "valley", `${holiday}假期 · 全天谷期`,
        `${date.m}月${date.d}日是${holiday}假期，中国法定节假日全天按谷期计价。`)]
    };
  } else if (date.wd === 0 || date.wd === 6) {
    const weekendName = date.wd === 0 ? "周日" : "周六";
    plan = {
      kind: "weekend",
      name: weekendName,
      label: `${date.m}月${date.d}日 · ${weekendName}`,
      segments: [make(0, 1440, "valley", "周末全天谷期",
        `今天是${weekendName}，周末全天按谷期计价。`)]
    };
  } else {
    plan = {
      kind: "weekday",
      label: `${date.m}月${date.d}日 · ${WEEKDAYS[date.wd]}工作日`,
      segments: [
        make(0, 540, "valley", "工作日早间谷期", "今天是工作日，09:00 前尚未进入高峰，按谷期计价。"),
        make(540, 720, "peak", "工作日上午高峰", "工作日 09:00–12:00 属于官方 API 的高峰时段。"),
        make(720, 840, "valley", "午间谷期", "工作日 12:00–14:00 是午间休息时段，计费回到谷期。"),
        make(840, 1080, "peak", "工作日下午高峰", "工作日 14:00–18:00 属于官方 API 的高峰时段。"),
        make(1080, 1440, "valley", "工作日晚间谷期", "工作日 18:00 后已过高峰，进入谷期直到下一次高峰开始。")
      ]
    };
  }
  planCache.set(dayIndex, plan);
  return plan;
}

function unknownSnapshot(nowMs, p) {
  const after = keyOf(p) > RULES.coverageTo;
  return {
    state: "unknown",
    nowMs,
    p,
    plan: null,
    seg: null,
    nextState: null,
    nextTransition: null,
    intervalStart: null,
    intervalEnd: null,
    reasonShort: "规则包未覆盖今天",
    why: after
      ? `内置规则包只覆盖到 ${RULES.coverageTo}，今天不在覆盖范围内。我不会猜测今天的峰谷状态，请核对官方价格页或更新规则包。`
      : `内置规则包从 ${RULES.coverageFrom} 才开始，今天的日期不在覆盖范围内，请核对官方价格页。`
  };
}

function getSnapshot(nowMs) {
  const p = beijingParts(nowMs);
  const plan = getDayPlan(p.dayIndex);
  if (!plan) return unknownSnapshot(nowMs, p);

  const currentIndex = plan.segments.findIndex(s => nowMs >= s.startMs && nowMs < s.endMs);
  const current = plan.segments[currentIndex < 0 ? 0 : currentIndex];
  let mergedStart = current.startMs;
  let mergedEnd = current.endMs;

  // Merge adjacent intervals with the same state, even across midnight.
  // Friday 18:00 → Monday 09:00 is therefore one continuous off-peak window.
  let backwardDay = p.dayIndex;
  let backwardSeg = current;
  while (backwardSeg.startMin === 0) {
    const prev = getDayPlan(backwardDay - 1);
    if (!prev) break;
    const prevSeg = prev.segments[prev.segments.length - 1];
    if (prevSeg.state !== current.state) break;
    mergedStart = prevSeg.startMs;
    backwardSeg = prevSeg;
    backwardDay -= 1;
  }

  let forwardDay = p.dayIndex;
  let forwardSeg = current;
  let dangling = false;
  while (forwardSeg.endMin === 1440) {
    const next = getDayPlan(forwardDay + 1);
    if (!next) {
      dangling = true;
      break;
    }
    const nextSeg = next.segments[0];
    if (nextSeg.state !== current.state) break;
    mergedEnd = nextSeg.endMs;
    forwardSeg = nextSeg;
    forwardDay += 1;
  }

  const nextTransition = dangling ? null : mergedEnd;
  return {
    state: current.state,
    nowMs,
    p,
    plan,
    seg: current,
    nextState: nextTransition !== null ? opposite(current.state) : null,
    nextTransition,
    intervalStart: mergedStart,
    intervalEnd: mergedEnd,
    reasonShort: current.short,
    why: current.why,
    dangling
  };
}

function durationParts(remainingMs) {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000 - 1e-7));
  return {
    totalSec,
    days: Math.floor(totalSec / 86400),
    hours: Math.floor((totalSec % 86400) / 3600),
    minutes: Math.floor((totalSec % 3600) / 60),
    seconds: totalSec % 60
  };
}
function fmtCount(remainingMs) {
  const d = durationParts(remainingMs);
  return `${pad(d.days * 24 + d.hours)}:${pad(d.minutes)}:${pad(d.seconds)}`;
}
function fmtCompact(remainingMs) {
  const d = durationParts(remainingMs);
  if (d.totalSec < 60) return `${pad(d.totalSec)} 秒`;
  const totalMin = Math.floor(d.totalSec / 60);
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const minutes = totalMin % 60;
  return days > 0 ? `${days}天 ${pad(hours)}:${pad(minutes)}` : `${pad(hours)}:${pad(minutes)}`;
}
function fmtHuman(remainingMs) {
  const totalMin = Math.max(0, Math.ceil(remainingMs / 60000 - 1e-7));
  if (totalMin < 1) return "不到 1 分钟";
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const minutes = totalMin % 60;
  if (days > 0) return hours > 0 ? `${days} 天 ${hours} 小时` : `${days} 天`;
  if (hours > 0) return minutes > 0 ? `${hours} 小时 ${minutes} 分` : `${hours} 小时`;
  return `${minutes} 分钟`;
}
function timeOfDay(ms) {
  const p = beijingParts(ms);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}
function fullClock(ms) {
  const p = beijingParts(ms);
  return `${p.y}年${p.m}月${p.d}日 ${WEEKDAYS[p.wd]} ${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}`;
}
function dateLabel(p) {
  return `${p.m}月${p.d}日 · ${WEEKDAYS[p.wd]}`;
}
function boundaryLabel(ms, referenceMs) {
  if (ms === null || ms === undefined) return "待更新";
  const a = beijingParts(ms);
  const b = beijingParts(referenceMs);
  const diff = a.dayIndex - b.dayIndex;
  const time = `${pad(a.hour)}:${pad(a.minute)}`;
  if (diff === 0) return time;
  if (diff === 1) return `明天 ${time}`;
  if (diff === -1) return `昨天 ${time}`;
  if (Math.abs(diff) >= 2 && Math.abs(diff) < 7) return `${WEEKDAYS[a.wd]} ${time}`;
  return `${a.m}月${a.d}日 ${time}`;
}
function remainingUntil(snapshot, boundary) {
  return boundary === null || boundary === undefined ? 0 : Math.max(0, boundary - snapshot.nowMs);
}

module.exports = {
  RULES,
  DAY_MS,
  WEEKDAYS,
  stateName,
  officialName,
  opposite,
  beijingParts,
  getDayPlan,
  getSnapshot,
  fmtCount,
  fmtCompact,
  fmtHuman,
  timeOfDay,
  fullClock,
  dateLabel,
  boundaryLabel,
  remainingUntil
};

      return module.exports;
    })();
    /* __OPTIONS_MODULE__ */
    const optionsModule = (() => {
      const module = { exports: {} };
      const exports = module.exports;
      "use strict";

const STYLE_OPTIONS = Object.freeze([
  { id: "banner", name: "通知横幅", hint: "轻量，接近系统通知" },
  { id: "alert", name: "提示对话框", hint: "居中确认，焦点明确" },
  { id: "capsule", name: "胶囊状态", hint: "极简，只看关键信息" },
  { id: "live", name: "实时活动", hint: "信息适中，带时段进度" },
  { id: "widget", name: "桌面小组件", hint: "信息最全，适合常驻" },
  { id: "popover", name: "弹出菜单", hint: "轻量操作，原生浮层" },
  { id: "sheet", name: "操作面板", hint: "选择明确，底部列表" },
  { id: "hud", name: "简约 HUD", hint: "短促醒目，大号倒计时" }
]);
const STYLE_IDS = Object.freeze(STYLE_OPTIONS.map(item => item.id));

// Persistent sidebar cards. These are the only two skins Settings offers.
const DOCK_STYLE_OPTIONS = Object.freeze([
  { id: "widget", name: "精致HuD", hint: "纯色卡片 · 环形进度" },
  { id: "hud", name: "简约HuD", hint: "深色卡片 · 大号倒计时" }
]);
const DOCK_STYLE_IDS = Object.freeze(DOCK_STYLE_OPTIONS.map(item => item.id));

// Transition reminders are intentionally separate from the persistent card:
// the preview button previews this popup, and the card keeps its chosen skin.
const REMINDER_POPUP_STYLE = "banner";

module.exports = { STYLE_OPTIONS, STYLE_IDS, DOCK_STYLE_OPTIONS, DOCK_STYLE_IDS, REMINDER_POPUP_STYLE };

      return module.exports;
    })();
    /* __CONTROLLER_MODULE__ */
    const controllerModule = ((require) => {
      const module = { exports: {} };
      const exports = module.exports;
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

      return module.exports;
    })(id => id === "./engine.cjs" ? engineModule : id === "./options.cjs" ? optionsModule : null);
    /* __POPUPS_MODULE__ */
    const popupsModule = ((require) => {
      const module = { exports: {} };
      const exports = module.exports;
      "use strict";

const {
  RULES,
  stateName,
  officialName,
  opposite,
  fmtCount,
  fmtHuman,
  boundaryLabel,
  remainingUntil
} = require("./engine.cjs");

/* ==========================================================================
   Flat Apple-style popup templates.
   The only visual styles are the eight approved in the popup prototype:
   native notification, alert, compact pill, live activity, widget, popover,
   action sheet, and a restrained system-style HUD.
   ========================================================================== */

function icon(name) {
  return `<svg class="icon" aria-hidden="true"><use href="#${name}"/></svg>`;
}
function closeButton() {
  return `<button type="button" class="pop-close" data-dismiss aria-label="收起这则提醒">${icon("i-close")}</button>`;
}
function countHTML(info) {
  const long = info.count.length > 8 ? " is-long" : "";
  return `<span class="num tide-count${long}">${info.count}</span>`;
}

function buildPopupInfo(snapshot) {
  if (!snapshot || snapshot.state === "unknown" || snapshot.nextTransition === null) return null;
  const phase = snapshot.state;
  const peak = phase === "peak";
  const remain = remainingUntil(snapshot, snapshot.nextTransition);
  const duration = snapshot.intervalEnd - snapshot.intervalStart;
  const elapsed = snapshot.nowMs - snapshot.intervalStart;
  const progress = duration > 0 ? Math.max(0, Math.min(100, (elapsed / duration) * 100)) : 0;
  return {
    phase,
    name: stateName(phase),
    nextName: stateName(opposite(phase)),
    official: officialName(phase),
    at: boundaryLabel(snapshot.nextTransition, snapshot.nowMs),
    start: boundaryLabel(snapshot.intervalStart, snapshot.nowMs),
    factor: peak ? "2 倍" : "5 折",
    icon: peak ? "i-sun" : "i-wave",
    remain,
    count: fmtCount(remain),
    human: fmtHuman(remain),
    progress: progress.toFixed(2),
    reason: snapshot.reasonShort
  };
}

function banner(info, phase) {
  return [
    `<div class="popup pop-banner" data-popup="banner" data-phase="${phase}" role="alert" aria-label="${info.name}提醒">`,
    `  <span class="app-icon">${icon(phase === "peak" ? "i-sun" : "i-wave")}</span>`,
    '  <div class="banner-copy">',
    `    <div class="banner-meta"><strong>DeepSeek 潮汐</strong><span class="banner-phase"><i></i>${info.name}</span><time>现在</time></div>`,
    `    <h3 class="banner-title">${info.name}提醒</h3>`,
    `    <p class="banner-body">API 单价为${info.nextName}的 ${info.factor}。<br>距下次${info.nextName} ${info.at} 还有 <b class="num">${countHTML(info)}</b>。</p>`,
    '  </div>',
    `  ${closeButton()}`,
    '</div>'
  ].join("");
}

function alertDialog(info, phase) {
  return [
    `<div class="popup pop-alert" data-popup="alert" data-phase="${phase}" role="alertdialog" aria-modal="true" aria-label="${info.name}提醒">`,
    '  <div class="alert-copy">',
    `    <h3 class="alert-title">${info.name}提醒</h3>`,
    `    <p class="alert-body">当前 API 单价为${info.nextName}的 ${info.factor}。<br>下次${info.nextName} ${info.at}，还有 ${countHTML(info)}。</p>`,
    '  </div>',
    '  <div class="alert-actions">',
    '    <button type="button" data-dismiss>稍后</button>',
    '    <button type="button" data-action="details">查看时段</button>',
    '  </div>',
    '</div>'
  ].join("");
}

function capsule(info, phase) {
  return [
    `<div class="popup pop-capsule" data-popup="capsule" data-phase="${phase}" role="alert" aria-label="${info.name}提醒">`,
    `  <span class="cap-icon">${icon(info.icon)}</span>`,
    `  <strong class="cap-title">${info.name}</strong>`,
    `  <span class="cap-next">距${info.nextName}</span>`,
    `  <b class="cap-count">${countHTML(info)}</b>`,
    `  ${closeButton()}`,
    '</div>'
  ].join("");
}

function liveActivity(info, phase) {
  return [
    `<div class="popup pop-live" data-popup="live" data-phase="${phase}" role="alert" aria-label="${info.name}提醒">`,
    '  <div class="live-top">',
    `    <div class="live-head"><span class="live-icon">${icon(info.icon)}</span><span class="live-title"><span class="live-app">DeepSeek 潮汐</span><strong class="live-state">${info.name}进行中</strong></span></div>`,
    `    <div class="live-clock"><span>距${info.nextName}</span><strong>${countHTML(info)}</strong></div>`,
    '  </div>',
    `  <div class="live-track" role="presentation"><span class="live-fill" style="width:${info.progress}%"></span></div>`,
    `  <div class="live-legend"><span><b>${info.start}</b> ${info.name}开始</span><span><b>${info.at}</b> ${info.nextName}开始</span></div>`,
    '</div>'
  ].join("");
}

function widget(info, phase) {
  const circumference = 2 * Math.PI * 34;
  const offset = (circumference * (1 - Number(info.progress) / 100)).toFixed(2);
  const subtitle = phase === "peak" ? "API 高峰时段" : "API 空闲时段";
  return [
    `<div class="popup pop-widget" data-popup="widget" data-phase="${phase}" role="alert" aria-label="${info.name}提醒">`,
    `  <div class="widget-top"><span class="widget-app">DeepSeek 潮汐</span><span class="widget-now"><i></i>当前</span></div>`,
    '  <div class="widget-mid">',
    `    <div class="widget-title"><strong class="widget-state">${info.name}</strong><span class="widget-sub">${subtitle}</span></div>`,
    '    <div class="widget-ring">',
    '      <svg class="ring-svg" viewBox="0 0 82 82" aria-hidden="true">',
    '        <circle class="ring-track" cx="41" cy="41" r="34" fill="none" stroke-width="6.5"/>',
    `        <circle class="ring-value" cx="41" cy="41" r="34" fill="none" stroke-width="6.5" stroke-linecap="round" stroke-dasharray="${circumference.toFixed(2)}" stroke-dashoffset="${offset}" transform="rotate(-90 41 41)"/>`,
    '      </svg>',
    `      ${icon(info.icon)}`,
    '    </div>',
    '  </div>',
    `  <div class="widget-bottom"><span class="widget-remain"><span class="widget-remain-label">距下次${info.nextName}</span><strong class="widget-count">${countHTML(info)}</strong></span><span class="widget-next">${info.at} 开始</span></div>`,
    '</div>'
  ].join("");
}

function popover(info, phase) {
  return [
    `<div class="popup pop-popover" data-popup="popover" data-phase="${phase}" role="alert" aria-label="${info.name}提醒">`,
    `  <div class="popover-head"><span class="app-icon">${icon("i-wave")}</span><span class="popover-app">DeepSeek 潮汐</span><span class="popover-pill"><i></i>${info.name}</span></div>`,
    '  <div class="popover-main">',
    `    <div class="popover-main-left"><span class="popover-label">当前时段</span><strong class="popover-state">${info.name}</strong><span class="popover-desc">API 单价为${info.nextName}的 ${info.factor}</span></div>`,
    `    <div class="popover-clock"><span>距${info.nextName}</span><strong>${countHTML(info)}</strong><small>${info.at} 开始</small></div>`,
    '  </div>',
    '  <div class="popover-actions">',
    '    <button type="button" class="mac-btn" data-dismiss>稍后</button>',
    '    <button type="button" class="mac-btn is-default" data-action="details">查看时段</button>',
    '  </div>',
    '</div>'
  ].join("");
}

function actionSheet(info, phase) {
  return [
    `<div class="popup pop-sheet" data-popup="sheet" data-phase="${phase}" role="alertdialog" aria-label="${info.name}提醒">`,
    '  <div class="sheet-group">',
    `    <div class="sheet-head"><strong>${info.name}提醒</strong><p>API 单价为${info.nextName}的 ${info.factor}。距下次${info.nextName}还有 ${countHTML(info)}。</p></div>`,
    '    <button type="button" class="sheet-row" data-action="details">查看时段详情</button>',
    '  </div>',
    '  <button type="button" class="sheet-cancel" data-dismiss>知道了</button>',
    '</div>'
  ].join("");
}

function hud(info, phase) {
  return [
    `<div class="popup pop-hud" data-popup="hud" data-phase="${phase}" role="alert" aria-label="${info.name}提醒">`,
    `  <div class="hud-head"><span class="hud-icon">${icon(info.icon)}</span><span><span class="hud-title">${info.name}</span><span class="hud-sub">API ${info.official}</span></span></div>`,
    `  <strong class="hud-count">${countHTML(info)}</strong>`,
    `  <div class="hud-meta"><span>距${info.nextName}</span><span>${info.at} 开始</span></div>`,
    `  <div class="hud-track" role="presentation"><span class="hud-fill" style="width:${info.progress}%"></span></div>`,
    '</div>'
  ].join("");
}

const TEMPLATES = {
  banner,
  alert: alertDialog,
  capsule,
  live: liveActivity,
  widget,
  popover,
  sheet: actionSheet,
  hud
};

function renderPopup(style, snapshot) {
  const info = buildPopupInfo(snapshot);
  if (!info) return null;
  const template = TEMPLATES[style] || TEMPLATES.banner;
  return { html: template(info, info.phase), info, style: TEMPLATES[style] ? style : "banner" };
}

/**
 * The two persistent sidebar cards chosen in Settings:
 *   widget — flat, color-blocked card with ring (green / orange)
 *   hud    — compact dark card with large countdown and thin progress bar
 * Known phases reuse the approved artwork; outside rule coverage a neutral
 * update notice stays visible in the same form factor.
 */
function renderAmbientWidget(snapshot, style = "widget") {
  if (!snapshot) return null;
  const dockStyle = style === "hud" ? "hud" : "widget";
  if (snapshot.state === "unknown") {
    if (dockStyle === "hud") {
      const html = [
        '<div class="popup pop-hud tide-sidebar-hud is-unknown" data-popup="dock" role="group" aria-label="DeepSeek 潮汐，规则待更新">',
        '  <div class="hud-head"><span class="hud-icon" aria-hidden="true">?</span><span><span class="hud-title">待更新</span><span class="hud-sub">规则未覆盖今天</span></span></div>',
        '  <strong class="hud-count">规则待更新</strong>',
        '  <div class="hud-meta"><span>请核对官方时段</span></div>',
        '  <div class="hud-track" role="presentation"><span class="hud-fill" style="width:0%"></span></div>',
        '</div>'
      ].join("");
      return { html, info: null, style: "hud", unknown: true };
    }
    const html = [
      '<div class="popup pop-widget tide-sidebar-widget-card is-unknown" data-popup="dock" role="group" aria-label="DeepSeek 潮汐，规则待更新">',
      '  <div class="widget-top"><span class="widget-app">DeepSeek 潮汐</span><span class="widget-now"><i></i>当前</span></div>',
      '  <div class="widget-mid">',
      '    <div class="widget-title"><strong class="widget-state">待更新</strong><span class="widget-sub">规则未覆盖今天</span></div>',
      '    <div class="widget-ring"><span class="tide-dock-unknown-mark" aria-hidden="true">?</span></div>',
      '  </div>',
      '  <div class="widget-bottom"><span class="widget-remain"><span class="widget-remain-label">请核对官方时段</span><strong class="widget-count">规则待更新</strong></span></div>',
      '</div>'
    ].join("");
    return { html, info: null, style: "widget", unknown: true };
  }
  const info = buildPopupInfo(snapshot);
  if (!info) return null;
  let html = (dockStyle === "hud" ? hud(info, info.phase) : widget(info, info.phase));
  html = html
    .replace(`class="popup pop-${dockStyle}"`, `class="popup pop-${dockStyle} tide-sidebar-${dockStyle}"`)
    .replace(`data-popup="${dockStyle}"`, 'data-popup="dock"')
    .replace(`role="alert" aria-label="${info.name}提醒"`, `role="group" aria-label="DeepSeek 潮汐，当前${info.name}，距${info.nextName}还有 ${info.count}"`);
  return { html, info, style: dockStyle, unknown: false };
}

module.exports = {
  RULES,
  buildPopupInfo,
  renderPopup,
  renderAmbientWidget,
  TEMPLATES
};

      return module.exports;
    })(id => id === "./engine.cjs" ? engineModule : null);
    /* __SOUND_MODULE__ */
    const soundModule = (() => {
      const module = { exports: {} };
      const exports = module.exports;
      "use strict";

/**
 * A short, soft, three-note bell synthesized with Web Audio.
 * No media files, network requests, speech, or OS automation are involved.
 * The returned controller keeps one AudioContext and exposes prime() for
 * user-gesture unlocking, play() for reminder popups, and dispose() for HMR.
 */
function createNotificationSound(scope) {
  let context = null;
  const Context = scope && (scope.AudioContext || scope.webkitAudioContext);

  function ensureContext() {
    if (context && context.state !== "closed") return context;
    if (typeof Context !== "function") return null;
    context = new Context();
    return context;
  }

  function render(ctx) {
    // Keep the peak quiet: DSH is foreground UI, not a siren.
    const master = ctx.createGain();
    master.gain.value = 0.38;
    master.connect(ctx.destination);
    const t0 = ctx.currentTime + 0.035;

    const voice = (frequency, start, duration, peak, harmonic) => {
      const osc = ctx.createOscillator();
      const envelope = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(frequency, start);
      envelope.gain.setValueAtTime(0.0001, start);
      envelope.gain.exponentialRampToValueAtTime(peak, start + 0.014);
      envelope.gain.exponentialRampToValueAtTime(peak * 0.24, start + Math.min(0.13, duration * 0.42));
      envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(envelope);
      envelope.connect(master);
      osc.start(start);
      osc.stop(start + duration + 0.035);

      if (harmonic > 0) {
        const shimmer = ctx.createOscillator();
        const shimmerGain = ctx.createGain();
        shimmer.type = "sine";
        shimmer.frequency.setValueAtTime(frequency * 2.004, start);
        shimmerGain.gain.setValueAtTime(0.0001, start);
        shimmerGain.gain.exponentialRampToValueAtTime(peak * harmonic, start + 0.012);
        shimmerGain.gain.exponentialRampToValueAtTime(0.0001, start + duration * 0.62);
        shimmer.connect(shimmerGain);
        shimmerGain.connect(master);
        shimmer.start(start);
        shimmer.stop(start + duration * 0.7);
      }
    };

    // Ascending E6–G6–B6 "da-ding" with a little crystal overtone.
    voice(1318.51, t0, 0.36, 0.24, 0.1);
    voice(1567.98, t0 + 0.105, 0.44, 0.28, 0.12);
    voice(1975.53, t0 + 0.22, 0.56, 0.16, 0.08);
  }

  function prime() {
    try {
      const ctx = ensureContext();
      if (!ctx) return false;
      if (ctx.state === "suspended" && typeof ctx.resume === "function") {
        const pending = ctx.resume();
        if (pending && typeof pending.catch === "function") pending.catch(() => {});
      }
      return ctx.state !== "closed";
    } catch (_) {
      return false;
    }
  }

  function play() {
    try {
      const ctx = ensureContext();
      if (!ctx) return false;
      if (ctx.state === "suspended" && typeof ctx.resume === "function") {
        const pending = ctx.resume();
        if (pending && typeof pending.then === "function") {
          pending.then(() => {
            try {
              if (ctx.state === "running") render(ctx);
            } catch (_) { /* audio is a progressive enhancement */ }
          }).catch(() => {});
          return true;
        }
        return false;
      }
      if (ctx.state === "closed") return false;
      render(ctx);
      return true;
    } catch (_) {
      return false;
    }
  }

  function dispose() {
    if (!context) return;
    try {
      const closing = context.close();
      if (closing && typeof closing.catch === "function") closing.catch(() => {});
    } catch (_) { /* already closed */ }
    context = null;
  }

  return { prime, play, dispose };
}

module.exports = { createNotificationSound };

      return module.exports;
    })();

    const { TideController } = controllerModule;
    const { DOCK_STYLE_OPTIONS, REMINDER_POPUP_STYLE } = optionsModule;
    const { renderPopup, renderAmbientWidget, buildPopupInfo } = popupsModule;
    const { createNotificationSound } = soundModule;
    const engine = engineModule;
    const CSS = "/* Vendored flat Apple-style popup visuals, scoped under .tide-root. */\n/* ==========================================================================\n   DeepSeek 潮汐 · 提醒弹窗样式\n   Flat, native-feeling popup specimens. No gradients, no glow, no app mock.\n   ========================================================================== */\n\n.tide-root {\n  --ui-font: -apple-system, BlinkMacSystemFont, \"SF Pro Text\", \"SF Pro Display\", \"Helvetica Neue\", \"Segoe UI Variable Text\", \"Segoe UI\", \"Microsoft YaHei UI\", \"Microsoft YaHei\", \"PingFang SC\", sans-serif;\n  --display-font: -apple-system, BlinkMacSystemFont, \"SF Pro Display\", \"Helvetica Neue\", \"Segoe UI Variable Display\", \"Segoe UI\", \"Microsoft YaHei UI\", \"Microsoft YaHei\", \"PingFang SC\", sans-serif;\n  --ease: cubic-bezier(.25, .8, .35, 1);\n}\n\n.tide-root[data-tide-scheme=\"light\"] {\n  color-scheme: light;\n  --page-bg: #F5F5F7;\n  --label: #1D1D1F;\n  --label-2: #6E6E73;\n  --label-3: #86868B;\n  --separator: rgba(60, 60, 67, .13);\n  --separator-strong: rgba(60, 60, 67, .2);\n  --fill: rgba(120, 120, 128, .12);\n  --fill-hover: rgba(120, 120, 128, .19);\n  --surface: #FFFFFF;\n  --surface-2: #F2F2F7;\n  --canvas: #E8E8ED;\n  --canvas-border: rgba(60, 60, 67, .055);\n  --blue: #007AFF;\n  --blue-fill: #007AFF;\n  --blue-on: #FFFFFF;\n  --blue-soft: rgba(0, 122, 255, .1);\n  --app-icon: #007AFF;\n  --control-bg: rgba(120, 120, 128, .12);\n  --control-selected: #FFFFFF;\n  --control-selected-fg: #1D1D1F;\n  --control-selected-shadow: 0 3px 8px rgba(0, 0, 0, .12), 0 1px 1px rgba(0, 0, 0, .04);\n  --banner-bg: rgba(255, 255, 255, .9);\n  --banner-border: rgba(60, 60, 67, .075);\n  --banner-shadow: 0 12px 30px -10px rgba(0, 0, 0, .17), 0 2px 6px rgba(0, 0, 0, .06);\n  --alert-bg: rgba(250, 250, 252, .94);\n  --alert-border: rgba(60, 60, 67, .07);\n  --alert-shadow: 0 20px 50px -12px rgba(0, 0, 0, .24), 0 4px 12px rgba(0, 0, 0, .06);\n  --pill-bg: #1D1D1F;\n  --pill-border: rgba(255, 255, 255, .08);\n  --pill-secondary: #A1A1A6;\n  --pill-shadow: 0 8px 20px -8px rgba(0, 0, 0, .24);\n  --sheet-bg: rgba(250, 250, 252, .9);\n  --sheet-border: rgba(60, 60, 67, .075);\n  --sheet-shadow: 0 22px 50px -16px rgba(0, 0, 0, .24), 0 4px 12px rgba(0, 0, 0, .07);\n  --popover-shadow: 0 14px 34px -10px rgba(0, 0, 0, .19), 0 3px 8px rgba(0, 0, 0, .07);\n  --hud-bg: rgba(29, 29, 31, .93);\n  --hud-border: rgba(255, 255, 255, .1);\n  --hud-text: #FFFFFF;\n  --hud-secondary: rgba(235, 235, 245, .62);\n  --hud-shadow: 0 16px 36px -12px rgba(0, 0, 0, .42), 0 3px 8px rgba(0, 0, 0, .16);\n  --hud-track: rgba(255, 255, 255, .18);\n  --soft-shadow: 0 3px 12px rgba(0, 0, 0, .055);\n  --demo-bg: #1D1D1F;\n  --demo-fg: #FFFFFF;\n  --demo-shadow: 0 16px 36px -12px rgba(0, 0, 0, .35);\n\n  --valley-fill: #34C759;\n  --valley-ink: #146C37;\n  --valley-tint: #EBF8EF;\n  --valley-outline: rgba(52, 199, 89, .22);\n  --valley-glyph: #082611;\n  --peak-fill: #FF9500;\n  --peak-ink: #A84A00;\n  --peak-tint: #FFF1DF;\n  --peak-outline: rgba(255, 149, 0, .24);\n  --peak-glyph: #2C1800;\n}\n\n.tide-root[data-tide-scheme=\"dark\"] {\n  color-scheme: dark;\n  --page-bg: #000000;\n  --label: #F5F5F7;\n  --label-2: #A1A1A6;\n  --label-3: #8E8E93;\n  --separator: rgba(255, 255, 255, .105);\n  --separator-strong: rgba(255, 255, 255, .18);\n  --fill: rgba(120, 120, 128, .24);\n  --fill-hover: rgba(120, 120, 128, .32);\n  --surface: #2C2C2E;\n  --surface-2: #1C1C1E;\n  --canvas: #1C1C1E;\n  --canvas-border: rgba(255, 255, 255, .045);\n  --blue: #0A84FF;\n  --blue-fill: #0A84FF;\n  --blue-on: #FFFFFF;\n  --blue-soft: rgba(10, 132, 255, .16);\n  --app-icon: #0A84FF;\n  --control-bg: rgba(120, 120, 128, .24);\n  --control-selected: #636366;\n  --control-selected-fg: #FFFFFF;\n  --control-selected-shadow: 0 3px 8px rgba(0, 0, 0, .32), 0 1px 1px rgba(0, 0, 0, .16);\n  --banner-bg: rgba(44, 44, 46, .88);\n  --banner-border: rgba(255, 255, 255, .09);\n  --banner-shadow: 0 16px 36px -12px rgba(0, 0, 0, .65), 0 2px 6px rgba(0, 0, 0, .3);\n  --alert-bg: rgba(44, 44, 46, .94);\n  --alert-border: rgba(255, 255, 255, .085);\n  --alert-shadow: 0 24px 55px -12px rgba(0, 0, 0, .8), 0 4px 12px rgba(0, 0, 0, .3);\n  --pill-bg: #000000;\n  --pill-border: rgba(255, 255, 255, .15);\n  --pill-secondary: #98989F;\n  --pill-shadow: 0 10px 24px -8px rgba(0, 0, 0, .8);\n  --sheet-bg: rgba(44, 44, 46, .92);\n  --sheet-border: rgba(255, 255, 255, .09);\n  --sheet-shadow: 0 24px 52px -14px rgba(0, 0, 0, .8), 0 4px 12px rgba(0, 0, 0, .3);\n  --popover-shadow: 0 20px 44px -12px rgba(0, 0, 0, .78), 0 4px 10px rgba(0, 0, 0, .32);\n  --hud-bg: rgba(58, 58, 60, .96);\n  --hud-border: rgba(255, 255, 255, .12);\n  --hud-text: #FFFFFF;\n  --hud-secondary: rgba(235, 235, 245, .6);\n  --hud-shadow: 0 18px 38px -12px rgba(0, 0, 0, .78), 0 3px 8px rgba(0, 0, 0, .25);\n  --hud-track: rgba(255, 255, 255, .18);\n  --soft-shadow: 0 4px 16px rgba(0, 0, 0, .22);\n  --demo-bg: #F2F2F7;\n  --demo-fg: #1D1D1F;\n  --demo-shadow: 0 14px 32px -12px rgba(0, 0, 0, .6);\n\n  --valley-fill: #30D158;\n  --valley-ink: #4AD86E;\n  --valley-tint: #12271B;\n  --valley-outline: rgba(48, 209, 88, .25);\n  --valley-glyph: #05210E;\n  --peak-fill: #FF9F0A;\n  --peak-ink: #FFB340;\n  --peak-tint: #2C2117;\n  --peak-outline: rgba(255, 159, 10, .27);\n  --peak-glyph: #291700;\n}\n\n@scope (.tide-root) {\n[data-phase=\"valley\"] {\n  --phase-fill: var(--valley-fill);\n  --phase-ink: var(--valley-ink);\n  --phase-tint: var(--valley-tint);\n  --phase-outline: var(--valley-outline);\n  --phase-glyph: var(--valley-glyph);\n}\n[data-phase=\"peak\"] {\n  --phase-fill: var(--peak-fill);\n  --phase-ink: var(--peak-ink);\n  --phase-tint: var(--peak-tint);\n  --phase-outline: var(--peak-outline);\n  --phase-glyph: var(--peak-glyph);\n}\n\n*, *::before, *::after { box-sizing: border-box; }\nhtml { min-height: 100%; background: var(--page-bg); }\nbody {\n  margin: 0;\n  min-width: 300px;\n  min-height: 100vh;\n  overflow-x: hidden;\n  background: var(--page-bg);\n  color: var(--label);\n  font-family: var(--ui-font);\n  font-size: 14px;\n  line-height: 1.5;\n  -webkit-font-smoothing: antialiased;\n  -moz-osx-font-smoothing: grayscale;\n  text-rendering: optimizeLegibility;\n  transition: background-color .25s ease, color .25s ease;\n}\nbutton { font: inherit; color: inherit; -webkit-tap-highlight-color: transparent; }\nbutton:focus-visible { outline: 2px solid var(--blue); outline-offset: 2px; }\n::selection { background: var(--blue-soft); }\n.icon { display: block; flex: none; width: 1em; height: 1em; }\n.num { font-variant-numeric: tabular-nums; font-feature-settings: \"tnum\" 1; }\n\n/* ==========================================================================\n   Quiet gallery chrome — labels and viewing controls, not part of any popup\n   ========================================================================== */\n\n.gallery-page {\n  width: min(calc(100% - 48px), 1360px);\n  margin: 0 auto;\n  padding: 25px 0 30px;\n}\n.masthead { display: flex; align-items: center; justify-content: space-between; gap: 18px; }\n.brand-lockup { display: inline-flex; align-items: center; gap: 10px; min-width: 0; }\n.brand-mark {\n  display: grid;\n  place-items: center;\n  flex: none;\n  width: 33px;\n  height: 33px;\n  border-radius: 8px;\n  background: var(--app-icon);\n  color: var(--blue-on);\n  font-size: 19px;\n}\n.brand-words { display: flex; flex-direction: column; gap: 1px; line-height: 1.25; }\n.brand-words strong { font-family: var(--display-font); color: var(--label); font-size: 14px; font-weight: 600; letter-spacing: .002em; }\n.brand-words small { color: var(--label-2); font-size: 11px; letter-spacing: .015em; }\n.mast-actions { display: inline-flex; align-items: center; gap: 9px; }\n.replay-all {\n  appearance: none;\n  display: inline-flex;\n  align-items: center;\n  gap: 5px;\n  height: 31px;\n  padding: 0 10px;\n  border: 0;\n  border-radius: 8px;\n  background: transparent;\n  color: var(--blue);\n  font-size: 12.5px;\n  font-weight: 500;\n  line-height: 1;\n  white-space: nowrap;\n  cursor: pointer;\n  transition: background .16s ease;\n}\n.replay-all:hover { background: var(--fill); }\n.replay-all:active { background: var(--fill-hover); }\n.replay-all .icon { font-size: 14px; }\n\n.segmented {\n  display: inline-flex;\n  align-items: center;\n  gap: 1px;\n  padding: 2px;\n  border-radius: 9px;\n  background: var(--control-bg);\n}\n.segmented button {\n  appearance: none;\n  height: 27px;\n  padding: 0 12px;\n  border: 0;\n  border-radius: 7px;\n  background: transparent;\n  color: var(--label);\n  font-size: 12px;\n  font-weight: 500;\n  line-height: 1;\n  white-space: nowrap;\n  cursor: pointer;\n  transition: background .16s ease, color .16s ease, box-shadow .16s ease;\n}\n.segmented button:hover:not(.is-active) { color: var(--label); background: var(--fill); }\n.segmented button.is-active { background: var(--control-selected); color: var(--control-selected-fg); box-shadow: var(--control-selected-shadow); }\n.theme-switch button { padding: 0 11px; }\n\n.intro {\n  display: flex;\n  align-items: flex-end;\n  justify-content: space-between;\n  gap: 24px;\n  margin-top: 29px;\n}\n.intro-copy h1 {\n  margin: 0;\n  color: var(--label);\n  font-family: var(--display-font);\n  font-size: clamp(30px, 3vw, 36px);\n  font-weight: 700;\n  line-height: 1.15;\n  letter-spacing: -.03em;\n}\n.intro-copy p { margin: 7px 0 0; color: var(--label-2); font-size: 13px; line-height: 1.55; letter-spacing: .002em; }\n.phase-control { display: inline-flex; align-items: center; flex: none; gap: 10px; padding-bottom: 2px; }\n.phase-control > span { color: var(--label-2); font-size: 12.5px; white-space: nowrap; }\n\n/* ==========================================================================\n   Specimen grid: flat neutral canvas, no decoration competing with popups\n   ========================================================================== */\n\n.popup-grid {\n  display: grid;\n  grid-template-columns: repeat(6, minmax(0, 1fr));\n  column-gap: 16px;\n  row-gap: 23px;\n  margin-top: 23px;\n  align-items: start;\n}\n.specimen { grid-column: span 2; min-width: 0; }\n.specimen.is-late { grid-column: 2 / span 2; }\n.specimen.is-late + .specimen { grid-column: 4 / span 2; }\n.specimen-head { display: flex; align-items: center; gap: 7px; min-width: 0; min-height: 21px; margin: 0 3px 8px; }\n.specimen-no { flex: none; width: 20px; color: var(--label-3); font-size: 11px; font-weight: 500; line-height: 1.4; font-variant-numeric: tabular-nums; }\n.specimen-name { flex: none; color: var(--label); font-size: 13px; font-weight: 600; line-height: 1.4; letter-spacing: .005em; }\n.specimen-tag { flex: 1; min-width: 0; overflow: hidden; color: var(--label-2); font-size: 11.5px; line-height: 1.4; white-space: nowrap; text-overflow: ellipsis; }\n.specimen-state { display: inline-flex; align-items: center; gap: 5px; flex: none; margin-left: auto; color: var(--label-2); font-size: 11px; line-height: 1.4; white-space: nowrap; }\n.specimen-state i { width: 6px; height: 6px; border-radius: 50%; background: var(--phase-fill); }\n\n.canvas {\n  position: relative;\n  display: grid;\n  place-items: center;\n  width: 100%;\n  height: 318px;\n  padding: 24px;\n  overflow: hidden;\n  border: 1px solid var(--canvas-border);\n  border-radius: 24px;\n  background: var(--canvas);\n  transition: background-color .25s ease, border-color .25s ease;\n}\n\n.popup {\n  position: relative;\n  color: var(--label);\n  font-family: var(--ui-font);\n  cursor: pointer;\n  transition: transform .2s var(--ease), opacity .17s ease, box-shadow .2s ease;\n}\n.popup:hover { transform: translateY(-1px); }\n.popup.is-dismissed { opacity: 0; pointer-events: none; transform: translateY(4px) scale(.985); }\n\n.popup .icon { display: block; }\n.app-icon {\n  display: grid;\n  place-items: center;\n  flex: none;\n  background: var(--app-icon);\n  color: var(--blue-on);\n}\n.app-icon .icon { stroke-width: 2.2; }\n\n.pop-close {\n  display: grid;\n  place-items: center;\n  flex: none;\n  width: 24px;\n  height: 24px;\n  padding: 0;\n  border: 0;\n  border-radius: 50%;\n  background: transparent;\n  color: var(--label-3);\n  font-size: 10.5px;\n  cursor: pointer;\n  transition: background .16s ease, color .16s ease;\n}\n.pop-close:hover { background: var(--fill); color: var(--label); }\n\n.replay { display: flex; flex-direction: column; align-items: center; gap: 9px; animation: tide-appear .22s var(--ease) both; }\n.replay button {\n  appearance: none;\n  display: inline-flex;\n  align-items: center;\n  gap: 6px;\n  height: 34px;\n  padding: 0 14px;\n  border: 1px solid var(--separator);\n  border-radius: 999px;\n  background: var(--surface);\n  color: var(--blue);\n  font-size: 12.5px;\n  font-weight: 500;\n  line-height: 1;\n  cursor: pointer;\n  box-shadow: var(--soft-shadow);\n  transition: transform .18s var(--ease), background .18s ease;\n}\n.replay button:hover { transform: translateY(-1px); background: var(--fill); }\n.replay button .icon { font-size: 13px; }\n.replay small { color: var(--label-3); font-size: 11px; line-height: 1.4; }\n\n/* ==========================================================================\n   01 · 通知横幅 — native-feeling macOS/iOS notification\n   ========================================================================== */\n\n.pop-banner {\n  display: flex;\n  align-items: flex-start;\n  gap: 12px;\n  width: min(100%, 386px);\n  padding: 13px 36px 13px 13px;\n  border: 1px solid var(--banner-border);\n  border-radius: 19px;\n  background: var(--banner-bg);\n  -webkit-backdrop-filter: blur(24px) saturate(1.15);\n  backdrop-filter: blur(24px) saturate(1.15);\n  box-shadow: var(--banner-shadow);\n  color: var(--label);\n}\n.pop-banner .app-icon { width: 40px; height: 40px; border-radius: 11px; font-size: 21px; }\n.banner-copy { flex: 1; min-width: 0; }\n.banner-meta { display: flex; align-items: center; gap: 6px; min-width: 0; line-height: 1.45; }\n.banner-meta strong { color: var(--label); font-size: 12px; font-weight: 600; white-space: nowrap; }\n.banner-phase { display: inline-flex; align-items: center; gap: 4px; padding: 1px 6px 1px 5px; border-radius: 999px; background: var(--phase-tint); color: var(--phase-ink); font-size: 10.5px; font-weight: 600; white-space: nowrap; }\n.banner-phase i { width: 5px; height: 5px; border-radius: 50%; background: var(--phase-fill); }\n.banner-meta time { margin-left: auto; color: var(--label-3); font-size: 11px; white-space: nowrap; }\n.pop-banner .pop-close { position: absolute; top: 9px; right: 9px; width: 22px; height: 22px; color: var(--label-3); }\n.banner-title { margin: 4px 0 0; color: var(--label); font-family: var(--display-font); font-size: 14.5px; font-weight: 600; line-height: 1.4; letter-spacing: -.005em; }\n.banner-body { margin: 2px 0 0; color: var(--label); font-size: 12.8px; font-weight: 400; line-height: 1.52; opacity: .86; }\n.banner-body b { color: var(--phase-ink); font-weight: 600; opacity: 1; }\n.banner-body b.num { font-weight: 600; letter-spacing: .002em; }\n\n/* ==========================================================================\n   02 · 提示对话框 — classic centered system alert\n   ========================================================================== */\n\n.pop-alert {\n  width: min(100%, 276px);\n  overflow: hidden;\n  border: 1px solid var(--alert-border);\n  border-radius: 15px;\n  background: var(--alert-bg);\n  -webkit-backdrop-filter: blur(30px) saturate(1.15);\n  backdrop-filter: blur(30px) saturate(1.15);\n  box-shadow: var(--alert-shadow);\n  color: var(--label);\n  text-align: center;\n}\n.alert-copy { padding: 19px 17px 16px; }\n.alert-title { margin: 0; color: var(--label); font-family: var(--display-font); font-size: 17px; font-weight: 600; line-height: 1.32; letter-spacing: -.012em; }\n.alert-body { margin: 5px 0 0; color: var(--label-2); font-size: 13px; font-weight: 400; line-height: 1.46; }\n.alert-body .num { color: var(--label-2); font-weight: 500; }\n.alert-actions { display: grid; grid-template-columns: 1fr 1fr; border-top: 1px solid var(--separator); }\n.alert-actions button {\n  appearance: none;\n  height: 45px;\n  padding: 0 8px;\n  border: 0;\n  background: transparent;\n  color: var(--blue);\n  font-family: var(--ui-font);\n  font-size: 17px;\n  font-weight: 400;\n  line-height: 1;\n  cursor: pointer;\n  transition: background .14s ease;\n}\n.alert-actions button:hover { background: var(--fill); }\n.alert-actions button:active { background: var(--fill-hover); }\n.alert-actions button + button { border-left: 1px solid var(--separator); font-weight: 600; }\n\n/* ==========================================================================\n   03 · 胶囊状态 — compact black pill, only the essentials\n   ========================================================================== */\n\n.pop-capsule {\n  display: inline-flex;\n  align-items: center;\n  gap: 9px;\n  width: min(100%, 318px);\n  height: 56px;\n  padding: 0 8px 0 10px;\n  border: 1px solid var(--pill-border);\n  border-radius: 999px;\n  background: var(--pill-bg);\n  color: #FFFFFF;\n  box-shadow: var(--pill-shadow);\n}\n.pop-capsule:hover { box-shadow: 0 11px 24px -8px rgba(0, 0, 0, .29); }\n.cap-icon { display: grid; place-items: center; flex: none; width: 31px; height: 31px; border-radius: 50%; background: var(--phase-fill); color: var(--phase-glyph); font-size: 17px; }\n.cap-title { flex: none; color: #FFFFFF; font-size: 15px; font-weight: 600; line-height: 1; letter-spacing: .01em; }\n.cap-next { flex: none; margin-left: 4px; color: var(--pill-secondary); font-size: 12.5px; font-weight: 500; line-height: 1; white-space: nowrap; }\n.cap-count { margin-left: auto; color: #FFFFFF; font-size: 15px; font-weight: 600; line-height: 1; letter-spacing: -.01em; white-space: nowrap; }\n.pop-capsule .pop-close { width: 26px; height: 26px; color: var(--pill-secondary); font-size: 10px; }\n.pop-capsule .pop-close:hover { background: rgba(255, 255, 255, .13); color: #FFFFFF; }\n\n/* ==========================================================================\n   04 · 实时活动 — tinted wide card with a thin progress indicator\n   ========================================================================== */\n\n.pop-live {\n  width: min(100%, 372px);\n  padding: 15px 17px 13px;\n  border: 1px solid var(--phase-outline);\n  border-radius: 26px;\n  background: var(--phase-tint);\n  color: var(--phase-ink);\n  box-shadow: var(--soft-shadow);\n}\n.live-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; }\n.live-head { display: flex; align-items: center; gap: 10px; min-width: 0; }\n.live-icon { display: grid; place-items: center; flex: none; width: 36px; height: 36px; border-radius: 50%; background: var(--phase-fill); color: var(--phase-glyph); font-size: 19px; }\n.live-title { display: flex; flex-direction: column; gap: 1px; min-width: 0; }\n.live-app { color: var(--phase-ink); font-size: 11px; font-weight: 600; line-height: 1.4; opacity: .72; white-space: nowrap; }\n.live-state { color: var(--phase-ink); font-family: var(--display-font); font-size: 19px; font-weight: 650; line-height: 1.25; letter-spacing: -.015em; white-space: nowrap; }\n.live-clock { display: flex; flex-direction: column; align-items: flex-end; flex: none; gap: 1px; text-align: right; }\n.live-clock span { color: var(--phase-ink); font-size: 11.5px; font-weight: 500; line-height: 1.4; opacity: .75; white-space: nowrap; }\n.live-clock strong { color: var(--phase-ink); font-family: var(--display-font); font-size: 24px; font-weight: 650; line-height: 1.2; letter-spacing: -.015em; white-space: nowrap; font-variant-numeric: tabular-nums; }\n.live-track { height: 5px; margin-top: 12px; overflow: hidden; border-radius: 999px; background: var(--phase-outline); }\n.live-fill { display: block; height: 100%; border-radius: inherit; background: var(--phase-fill); }\n.live-legend { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 6px; color: var(--phase-ink); font-size: 11px; font-weight: 500; line-height: 1.4; opacity: .8; white-space: nowrap; }\n.live-legend b { font-weight: 650; font-variant-numeric: tabular-nums; }\n\n/* ==========================================================================\n   05 · 桌面小组件 — flat, color-blocked square widget with a ring\n   ========================================================================== */\n\n.pop-widget {\n  display: flex;\n  flex-direction: column;\n  width: min(100%, 284px);\n  height: 228px;\n  padding: 16px 18px 15px;\n  border-radius: 27px;\n  background: var(--phase-fill);\n  color: var(--phase-glyph);\n  box-shadow: var(--soft-shadow);\n}\n.widget-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; line-height: 1.3; }\n.widget-app { font-size: 11px; font-weight: 600; letter-spacing: .014em; opacity: .72; }\n.widget-now { display: inline-flex; align-items: center; gap: 4px; font-size: 10.5px; font-weight: 600; opacity: .68; white-space: nowrap; }\n.widget-now i { width: 5px; height: 5px; border-radius: 50%; background: currentColor; opacity: .85; }\n.widget-mid { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 9px; }\n.widget-title { min-width: 0; }\n.widget-state { display: block; color: var(--phase-glyph); font-family: var(--display-font); font-size: 34px; font-weight: 700; line-height: 1.15; letter-spacing: -.028em; }\n.widget-sub { display: block; margin-top: 4px; color: var(--phase-glyph); font-size: 12.5px; font-weight: 500; line-height: 1.4; opacity: .72; white-space: nowrap; }\n.widget-ring { position: relative; display: grid; place-items: center; flex: none; width: 82px; height: 82px; }\n.widget-ring .ring-svg { display: block; width: 82px; height: 82px; overflow: visible; }\n.widget-ring .ring-track { stroke: currentColor; opacity: .19; }\n.widget-ring .ring-value { stroke: currentColor; }\n.widget-ring > .icon { position: absolute; font-size: 24px; color: var(--phase-glyph); }\n.widget-bottom { display: flex; align-items: flex-end; justify-content: space-between; gap: 10px; margin-top: auto; }\n.widget-remain { display: flex; flex-direction: column; gap: 1px; min-width: 0; }\n.widget-remain-label { font-size: 11.5px; font-weight: 550; line-height: 1.4; opacity: .72; white-space: nowrap; }\n.widget-count { font-family: var(--display-font); font-size: 25px; font-weight: 650; line-height: 1.24; letter-spacing: -.025em; white-space: nowrap; font-variant-numeric: tabular-nums; }\n.widget-next { flex: none; padding-bottom: 3px; font-size: 12px; font-weight: 600; line-height: 1.4; opacity: .74; white-space: nowrap; font-variant-numeric: tabular-nums; }\n\n/* ==========================================================================\n   06 · 弹出菜单 — macOS-style popover with a caret and two actions\n   ========================================================================== */\n\n.pop-popover {\n  width: min(100%, 308px);\n  margin-top: 7px;\n  border: 1px solid var(--separator);\n  border-radius: 14px;\n  background: var(--surface);\n  color: var(--label);\n  box-shadow: var(--popover-shadow);\n}\n.pop-popover::before {\n  content: \"\";\n  position: absolute;\n  top: -6.5px;\n  left: 50%;\n  width: 12px;\n  height: 12px;\n  border-top: 1px solid var(--separator);\n  border-left: 1px solid var(--separator);\n  border-top-left-radius: 2px;\n  background: var(--surface);\n  transform: translateX(-50%) rotate(45deg);\n}\n.popover-head { display: flex; align-items: center; gap: 7px; padding: 14px 16px 0; }\n.popover-head .app-icon { width: 23px; height: 23px; border-radius: 6px; font-size: 13px; }\n.popover-app { color: var(--label); font-size: 13px; font-weight: 600; line-height: 1.4; letter-spacing: .002em; }\n.popover-pill { display: inline-flex; align-items: center; gap: 4px; margin-left: auto; padding: 2px 8px 2px 7px; border-radius: 999px; background: var(--phase-tint); color: var(--phase-ink); font-size: 11px; font-weight: 600; line-height: 1.5; }\n.popover-pill i { width: 5px; height: 5px; border-radius: 50%; background: var(--phase-fill); }\n.popover-main { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 12px 16px 14px; }\n.popover-main-left { min-width: 0; }\n.popover-label { display: block; color: var(--label-2); font-size: 11px; font-weight: 500; line-height: 1.4; letter-spacing: .025em; }\n.popover-state { display: block; margin-top: 1px; color: var(--label); font-family: var(--display-font); font-size: 25px; font-weight: 650; line-height: 1.22; letter-spacing: -.022em; }\n.popover-desc { display: block; margin-top: 2px; color: var(--label-2); font-size: 12px; line-height: 1.4; white-space: nowrap; }\n.popover-clock { display: flex; flex-direction: column; align-items: flex-end; flex: none; text-align: right; }\n.popover-clock span { color: var(--label-2); font-size: 11px; font-weight: 500; line-height: 1.4; white-space: nowrap; }\n.popover-clock strong { color: var(--phase-ink); font-family: var(--display-font); font-size: 22px; font-weight: 650; line-height: 1.28; letter-spacing: -.012em; font-variant-numeric: tabular-nums; white-space: nowrap; }\n.popover-clock small { color: var(--label-2); font-size: 11px; line-height: 1.4; white-space: nowrap; font-variant-numeric: tabular-nums; }\n.popover-actions { display: flex; align-items: center; justify-content: flex-end; gap: 7px; padding: 10px 12px; border-top: 1px solid var(--separator); }\n.mac-btn {\n  appearance: none;\n  height: 28px;\n  padding: 0 12px;\n  border: 0;\n  border-radius: 7px;\n  background: var(--fill);\n  color: var(--label);\n  font-family: var(--ui-font);\n  font-size: 12.5px;\n  font-weight: 500;\n  line-height: 1;\n  white-space: nowrap;\n  cursor: pointer;\n  transition: background .16s ease, filter .16s ease;\n}\n.mac-btn:hover { background: var(--fill-hover); }\n.mac-btn.is-default { background: var(--blue-fill); color: var(--blue-on); }\n.mac-btn.is-default:hover { filter: brightness(1.06); }\n\n/* ==========================================================================\n   07 · 操作面板 — grouped action sheet with a separate cancel button\n   ========================================================================== */\n\n.pop-sheet { display: flex; flex-direction: column; gap: 8px; width: min(100%, 322px); }\n.sheet-group {\n  overflow: hidden;\n  border: 1px solid var(--sheet-border);\n  border-radius: 14px;\n  background: var(--sheet-bg);\n  -webkit-backdrop-filter: blur(30px) saturate(1.15);\n  backdrop-filter: blur(30px) saturate(1.15);\n  box-shadow: var(--sheet-shadow);\n  text-align: center;\n}\n.sheet-head { padding: 13px 16px 12px; }\n.sheet-head strong { display: block; color: var(--label-2); font-size: 13px; font-weight: 600; line-height: 1.4; }\n.sheet-head p { margin: 3px 0 0; color: var(--label-2); font-size: 12.5px; font-weight: 400; line-height: 1.46; }\n.sheet-row {\n  appearance: none;\n  display: block;\n  width: 100%;\n  height: 49px;\n  padding: 0 12px;\n  border: 0;\n  border-top: 1px solid var(--separator);\n  background: transparent;\n  color: var(--blue);\n  font-family: var(--ui-font);\n  font-size: 17px;\n  font-weight: 400;\n  line-height: 1;\n  cursor: pointer;\n  transition: background .14s ease;\n}\n.sheet-row:hover { background: var(--fill); }\n.sheet-row:active { background: var(--fill-hover); }\n.sheet-cancel {\n  appearance: none;\n  width: 100%;\n  height: 51px;\n  padding: 0 12px;\n  border: 1px solid var(--sheet-border);\n  border-radius: 14px;\n  background: var(--sheet-bg);\n  -webkit-backdrop-filter: blur(30px) saturate(1.15);\n  backdrop-filter: blur(30px) saturate(1.15);\n  color: var(--blue);\n  font-family: var(--ui-font);\n  font-size: 17px;\n  font-weight: 600;\n  line-height: 1;\n  cursor: pointer;\n  box-shadow: var(--sheet-shadow);\n  transition: background .14s ease;\n}\n.sheet-cancel:hover { background: var(--fill-hover); }\n\n/* ==========================================================================\n   08 · 简约 HUD — dark system-style overlay with a clear countdown\n   ========================================================================== */\n\n.pop-hud {\n  width: min(100%, 226px);\n  padding: 16px 17px 15px;\n  border: 1px solid var(--hud-border);\n  border-radius: 25px;\n  background: var(--hud-bg);\n  -webkit-backdrop-filter: blur(26px) saturate(1.1);\n  backdrop-filter: blur(26px) saturate(1.1);\n  color: var(--hud-text);\n  box-shadow: var(--hud-shadow);\n}\n.hud-head { display: flex; align-items: center; gap: 9px; }\n.hud-icon { display: grid; place-items: center; flex: none; width: 33px; height: 33px; border-radius: 50%; background: var(--phase-fill); color: var(--phase-glyph); font-size: 18px; }\n.hud-head > span:last-child { display: flex; flex-direction: column; gap: 1px; min-width: 0; }\n.hud-title { color: var(--hud-text); font-family: var(--display-font); font-size: 16px; font-weight: 600; line-height: 1.3; letter-spacing: -.005em; }\n.hud-sub { color: var(--hud-secondary); font-size: 11px; line-height: 1.4; white-space: nowrap; }\n.hud-count { display: block; margin-top: 13px; color: var(--hud-text); font-family: var(--display-font); font-size: 30px; font-weight: 600; line-height: 1.18; letter-spacing: -.025em; white-space: nowrap; font-variant-numeric: tabular-nums; }\n.hud-meta { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 4px; color: var(--hud-secondary); font-size: 11.5px; font-weight: 500; line-height: 1.4; white-space: nowrap; font-variant-numeric: tabular-nums; }\n.hud-track { height: 4px; margin-top: 10px; overflow: hidden; border-radius: 999px; background: var(--hud-track); }\n.hud-fill { display: block; height: 100%; border-radius: inherit; background: var(--phase-fill); }\n\n/* ==========================================================================\n   Footer, feedback and motion\n   ========================================================================== */\n\n.gallery-foot { margin-top: 22px; padding-top: 14px; border-top: 1px solid var(--separator); color: var(--label-3); font-size: 11px; line-height: 1.65; }\n.gallery-foot p { margin: 0; }\n.gallery-foot p + p { margin-top: 2px; }\n\n.demo-toast {\n  position: fixed;\n  z-index: 99;\n  left: 50%;\n  bottom: 22px;\n  display: flex;\n  align-items: center;\n  gap: 7px;\n  max-width: min(520px, calc(100% - 28px));\n  padding: 10px 14px 10px 11px;\n  border-radius: 12px;\n  background: var(--demo-bg);\n  color: var(--demo-fg);\n  font-size: 12px;\n  line-height: 1.5;\n  box-shadow: var(--demo-shadow);\n  opacity: 0;\n  pointer-events: none;\n  transform: translate(-50%, 7px);\n  transition: opacity .2s ease, transform .22s var(--ease);\n}\n.demo-toast.is-visible { opacity: 1; transform: translate(-50%, 0); }\n.demo-toast .icon { font-size: 14px; opacity: .7; }\n\n@keyframes tide-appear { from { opacity: 0; transform: translateY(5px) scale(.98); } to { opacity: 1; transform: translateY(0) scale(1); } }\n\n/* ==========================================================================\n   Responsive\n   ========================================================================== */\n\n@media (max-width: 1120px) {\n  .gallery-page { width: min(calc(100% - 40px), 1360px); }\n  .popup-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }\n  .specimen, .specimen.is-late, .specimen.is-late + .specimen { grid-column: span 2; }\n}\n@media (max-width: 920px) {\n  .gallery-page { width: min(calc(100% - 32px), 1360px); padding-top: 19px; }\n  .intro { flex-direction: column; align-items: flex-start; gap: 13px; margin-top: 25px; }\n  .phase-control { padding-bottom: 0; }\n  .popup-grid { margin-top: 20px; row-gap: 21px; }\n}\n@media (max-width: 760px) {\n  .popup-grid { grid-template-columns: minmax(0, 1fr); }\n  .specimen, .specimen.is-late, .specimen.is-late + .specimen { grid-column: 1 / -1; }\n  .specimen-tag { display: none; }\n  .specimen-head { margin-left: 2px; margin-right: 2px; }\n}\n@media (max-width: 560px) {\n  .gallery-page { width: calc(100% - 24px); padding-top: 15px; padding-bottom: 22px; }\n  .brand-mark { width: 31px; height: 31px; border-radius: 7px; font-size: 17px; }\n  .brand-words strong { font-size: 13px; }\n  .brand-words small { font-size: 10px; }\n  .mast-actions { gap: 4px; }\n  .replay-all { width: 32px; padding: 0; justify-content: center; }\n  .replay-all span { display: none; }\n  .segmented button { padding: 0 10px; font-size: 11.5px; }\n  .intro { margin-top: 23px; gap: 11px; }\n  .intro-copy h1 { font-size: 30px; }\n  .intro-copy p { margin-top: 6px; font-size: 12px; max-width: 330px; }\n  .phase-control { gap: 8px; }\n  .phase-control > span { font-size: 12px; }\n  .popup-grid { margin-top: 18px; row-gap: 19px; }\n  .specimen-name { font-size: 12.5px; }\n  .canvas { height: 312px; padding: 15px; border-radius: 22px; }\n  .pop-banner { padding-left: 11px; padding-right: 32px; gap: 10px; border-radius: 17px; }\n  .pop-banner .app-icon { width: 37px; height: 37px; border-radius: 10px; font-size: 19px; }\n  .banner-title { font-size: 13.8px; }\n  .banner-body { font-size: 12.1px; }\n  .pop-widget { width: 100%; max-width: 300px; }\n  .pop-live { width: 100%; }\n  .pop-popover, .pop-sheet { width: 100%; }\n  .pop-capsule { width: 100%; padding-right: 6px; }\n  .cap-next { margin-left: 2px; }\n  .gallery-foot { font-size: 10.5px; line-height: 1.65; }\n  .demo-toast { bottom: 14px; font-size: 11px; padding: 9px 12px; }\n}\n@media (max-width: 370px) {\n  .segmented button { padding: 0 9px; }\n  .theme-switch button { padding: 0 9px; }\n  .canvas { padding-left: 12px; padding-right: 12px; }\n  .intro-copy h1 { font-size: 28px; }\n  .cap-next { display: none; }\n  .pop-live { padding-left: 14px; padding-right: 14px; }\n  .live-state { font-size: 17px; }\n  .live-clock strong { font-size: 21px; }\n  .widget-state { font-size: 32px; }\n  .popover-main { padding-left: 14px; padding-right: 14px; }\n  .popover-clock strong { font-size: 20px; }\n  .hud-count { font-size: 28px; }\n}\n\n@media (prefers-reduced-motion: reduce) {\n  *, *::before, *::after {\n    animation-duration: .001ms !important;\n    animation-iteration-count: 1 !important;\n    transition-duration: .001ms !important;\n  }\n}\n\n}\n\n\n/* ==========================================================================\n   DSH integration surfaces for DeepSeek 潮汐\n   The eight popup skins above keep their approved scoped flat Apple styling.\n   This sheet only positions those windows and styles the sidebar entry +\n   compact settings panel in a matching native-feeling language.\n   ========================================================================== */\n\n.tide-root,\n.tide-root *,\n.tide-root *::before,\n.tide-root *::after {\n  box-sizing: border-box;\n}\n.tide-root {\n  color: var(--label);\n  font-family: var(--ui-font);\n  font-size: 14px;\n  line-height: 1.5;\n  -webkit-font-smoothing: antialiased;\n}\n\n/* --------------------------------------------------------------------------\n   Sidebar footer entry — a full, readable row with app icon, name and phase.\n   The settings surface is portaled out of this subtree, so opening it never\n   changes :has(...) layout rules or the geometry of this row.\n   -------------------------------------------------------------------------- */\n\n.tide-root.tide-footer {\n  position: relative;\n  display: flex;\n  align-items: center;\n  flex: none;\n  width: 100%;\n  height: 42px;\n  margin: 0;\n  color: inherit;\n  font-family: inherit;\n  cursor: default;\n}\n.tide-root.tide-footer.is-rail {\n  justify-content: center;\n  width: 36px;\n  height: 36px;\n  margin: 0;\n}\n.tide-footer-btn {\n  appearance: none;\n  position: relative;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  gap: 8px;\n  flex: none;\n  width: 100%;\n  height: 42px;\n  margin: 0;\n  padding: 0 10px 0 8px;\n  overflow: hidden;\n  border: 0;\n  border-radius: 12px;\n  background: transparent;\n  color: var(--dsw-alias-label-primary, var(--label));\n  font-family: inherit;\n  font-size: 14px;\n  font-weight: inherit;\n  line-height: 1;\n  text-align: center;\n  cursor: pointer;\n  transition: background .15s ease;\n}\n.tide-footer-btn:hover,\n.tide-footer-btn[data-active] {\n  background: var(--dsw-alias-interactive-bg-hover, var(--fill));\n}\n.tide-footer-btn:focus-visible {\n  outline: 2px solid var(--dsw-focus-ring-color, var(--blue));\n  outline-offset: -2px;\n}\n.tide-footer-appicon {\n  display: grid;\n  place-items: center;\n  flex: none;\n  width: 21px;\n  height: 21px;\n  border-radius: 6px;\n  background: var(--app-icon);\n  color: var(--blue-on);\n}\n.tide-footer-appicon .icon { width: 14px; height: 14px; }\n.tide-footer-btn.is-rail,\n.tide-root.tide-footer.is-rail .tide-footer-btn {\n  justify-content: center;\n  gap: 0;\n  width: 36px;\n  height: 36px;\n  padding: 0;\n  border-radius: 50%;\n  corner-shape: round;\n}\n.tide-footer-label {\n  min-width: 0;\n  overflow: hidden;\n  color: inherit;\n  font-size: 14px;\n  font-weight: inherit;\n  line-height: 1.35;\n  white-space: nowrap;\n  text-overflow: ellipsis;\n}\n.tide-footer-chip {\n  position: absolute;\n  top: 50%;\n  right: 10px;\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n  flex: none;\n  height: 21px;\n  padding: 0 7px;\n  border-radius: 999px;\n  background: var(--phase-tint);\n  color: var(--phase-ink);\n  font-size: 11px;\n  font-weight: 600;\n  line-height: 1;\n  letter-spacing: .01em;\n  white-space: nowrap;\n  transform: translateY(-50%);\n}\n.tide-footer-chip i {\n  width: 5px;\n  height: 5px;\n  border-radius: 50%;\n  background: var(--phase-fill);\n}\n.tide-footer-chip.is-unknown {\n  background: var(--fill);\n  color: var(--label-2);\n}\n.tide-footer-chip.is-unknown i { background: var(--label-3); }\n.tide-footer-dot {\n  position: absolute;\n  right: 0;\n  bottom: 1px;\n  display: grid;\n  place-items: center;\n  width: 16px;\n  height: 16px;\n  border: 2px solid var(--dsw-specific-sidebar-fill, var(--surface-2));\n  border-radius: 50%;\n  corner-shape: round;\n  background: var(--phase-fill);\n  color: var(--phase-glyph);\n  font-family: var(--ui-font);\n  font-size: 8.5px;\n  font-style: normal;\n  font-weight: 700;\n  line-height: 1;\n}\n.tide-footer-dot.is-unknown {\n  background: var(--fill-hover);\n  color: var(--label-2);\n}\n\n/* --------------------------------------------------------------------------\n   Settings popover, anchored above the footer entry\n   -------------------------------------------------------------------------- */\n\n@keyframes tide-panel-in {\n  from { opacity: 0; transform: translateY(5px) scale(.985); }\n  to { opacity: 1; transform: translateY(0) scale(1); }\n}\n\n.tide-settings-panel {\n  position: fixed;\n  z-index: 70;\n  width: 360px;\n  max-width: calc(100vw - 24px);\n  overflow-x: hidden;\n  overflow-y: auto;\n  overscroll-behavior: contain;\n  border: 1px solid var(--separator);\n  border-radius: 18px;\n  background: var(--surface);\n  color: var(--label);\n  font-family: var(--ui-font);\n  box-shadow: var(--popover-shadow), 0 26px 65px -28px rgba(0, 0, 0, .32);\n  scrollbar-width: thin;\n  animation: tide-panel-in .19s var(--ease) both;\n}\n.tide-settings-panel::-webkit-scrollbar { width: 6px; }\n.tide-settings-panel::-webkit-scrollbar-thumb { background: var(--fill-hover); border-radius: 999px; }\n\n.tide-settings-head {\n  display: flex;\n  align-items: center;\n  gap: 10px;\n  padding: 15px 15px 12px 16px;\n}\n.tide-panel-appicon {\n  display: grid;\n  place-items: center;\n  flex: none;\n  width: 35px;\n  height: 35px;\n  border-radius: 10px;\n  background: var(--app-icon);\n  color: var(--blue-on);\n}\n.tide-panel-appicon .icon { width: 21px; height: 21px; }\n.tide-panel-heading { flex: 1; min-width: 0; }\n.tide-panel-heading strong {\n  display: block;\n  color: var(--label);\n  font-family: var(--display-font);\n  font-size: 15.5px;\n  font-weight: 650;\n  line-height: 1.3;\n  letter-spacing: -.005em;\n}\n.tide-panel-heading span {\n  display: block;\n  margin-top: 1px;\n  color: var(--label-2);\n  font-size: 11.5px;\n  line-height: 1.4;\n}\n.tide-panel-close {\n  display: grid;\n  place-items: center;\n  flex: none;\n  width: 28px;\n  height: 28px;\n  padding: 0;\n  border: 0;\n  border-radius: 50%;\n  background: var(--fill);\n  color: var(--label-2);\n  font-size: 11px;\n  cursor: pointer;\n  transition: background .15s ease, color .15s ease;\n}\n.tide-panel-close:hover { background: var(--fill-hover); color: var(--label); }\n.tide-panel-close .icon { width: 11px; height: 11px; }\n\n.tide-status-card {\n  margin: 0 16px;\n  padding: 13px 14px 12px;\n  border: 1px solid var(--phase-outline);\n  border-radius: 16px;\n  background: var(--phase-tint);\n  color: var(--phase-ink);\n}\n.tide-status-card.is-unknown {\n  border-color: var(--separator);\n  background: var(--surface-2);\n  color: var(--label-2);\n}\n.tide-status-top { display: flex; align-items: center; gap: 10px; }\n.tide-status-icon {\n  display: grid;\n  place-items: center;\n  flex: none;\n  width: 35px;\n  height: 35px;\n  border-radius: 50%;\n  background: var(--phase-fill);\n  color: var(--phase-glyph);\n}\n.tide-status-icon .icon { width: 19px; height: 19px; }\n.tide-status-card.is-unknown .tide-status-icon { background: var(--fill-hover); color: var(--label-2); }\n.tide-status-heading { flex: 1; min-width: 0; }\n.tide-status-name {\n  display: block;\n  color: var(--phase-ink);\n  font-family: var(--display-font);\n  font-size: 24px;\n  font-weight: 700;\n  line-height: 1.14;\n  letter-spacing: -.025em;\n}\n.tide-status-card.is-unknown .tide-status-name { font-size: 18px; color: var(--label); }\n.tide-status-sub {\n  display: block;\n  margin-top: 8px;\n  color: var(--phase-ink);\n  font-size: 11.5px;\n  font-weight: 500;\n  line-height: 1.4;\n  opacity: .8;\n  white-space: nowrap;\n}\n.tide-status-card.is-unknown .tide-status-sub { color: var(--label-2); }\n.tide-status-clock { flex: none; text-align: right; }\n.tide-status-clock span {\n  display: block;\n  color: var(--phase-ink);\n  font-size: 11px;\n  font-weight: 500;\n  line-height: 1.4;\n  opacity: .74;\n  white-space: nowrap;\n}\n.tide-status-clock strong {\n  display: block;\n  margin-top: 1px;\n  color: var(--phase-ink);\n  font-family: var(--display-font);\n  font-size: 22px;\n  font-weight: 650;\n  line-height: 1.25;\n  letter-spacing: -.015em;\n  font-variant-numeric: tabular-nums;\n  white-space: nowrap;\n}\n.tide-status-long { margin-top: 10px; }\n.tide-status-track {\n  height: 4px;\n  overflow: hidden;\n  border-radius: 999px;\n  background: var(--phase-outline);\n}\n.tide-status-fill {\n  display: block;\n  height: 100%;\n  border-radius: inherit;\n  background: var(--phase-fill);\n  transition: width .45s linear;\n}\n.tide-status-legend {\n  display: flex;\n  justify-content: space-between;\n  gap: 10px;\n  margin-top: 5px;\n  color: var(--phase-ink);\n  font-size: 10.5px;\n  font-weight: 500;\n  line-height: 1.45;\n  opacity: .8;\n}\n.tide-status-legend b { font-weight: 650; font-variant-numeric: tabular-nums; }\n.tide-status-reason {\n  margin: 9px 0 0;\n  color: var(--phase-ink);\n  font-size: 11.5px;\n  line-height: 1.62;\n  opacity: .82;\n}\n.tide-status-card.is-unknown .tide-status-reason { margin-top: 7px; }\n\n.tide-settings-body { padding: 13px 16px 0; }\n.tide-setting-group {\n  display: flex;\n  align-items: center;\n  gap: 12px;\n  padding: 10px 12px;\n  border-radius: 12px;\n  background: var(--surface-2);\n}\n.tide-setting-copy { flex: 1; min-width: 0; }\n.tide-setting-copy strong {\n  display: block;\n  color: var(--label);\n  font-size: 13px;\n  font-weight: 600;\n  line-height: 1.4;\n}\n.tide-setting-copy span {\n  display: block;\n  margin-top: 1px;\n  color: var(--label-2);\n  font-size: 11px;\n  line-height: 1.45;\n}\n.tide-switch {\n  appearance: none;\n  position: relative;\n  flex: none;\n  width: 43px;\n  height: 26px;\n  padding: 0;\n  border: 0;\n  border-radius: 999px;\n  background: var(--fill-hover);\n  cursor: pointer;\n  corner-shape: round;\n  transition: background .18s ease;\n}\n.tide-switch:hover { filter: brightness(.97); }\n.tide-switch[aria-checked=\"true\"] { background: var(--blue-fill); }\n.tide-switch-thumb {\n  position: absolute;\n  top: 2px;\n  left: 2px;\n  width: 22px;\n  height: 22px;\n  border-radius: 50%;\n  background: #FFFFFF;\n  box-shadow: 0 2px 5px rgba(0, 0, 0, .22), 0 0 0 .5px rgba(0, 0, 0, .06);\n  transition: transform .2s var(--ease);\n}\n.tide-switch[aria-checked=\"true\"] .tide-switch-thumb { transform: translateX(17px); }\n\n.tide-style-section { margin-top: 14px; }\n.tide-section-heading {\n  display: flex;\n  align-items: baseline;\n  justify-content: space-between;\n  gap: 10px;\n  padding: 0 2px;\n}\n.tide-section-heading strong {\n  color: var(--label);\n  font-size: 12.5px;\n  font-weight: 600;\n  line-height: 1.4;\n}\n.tide-section-heading span {\n  color: var(--label-2);\n  font-size: 10.5px;\n  line-height: 1.4;\n}\n.tide-style-grid {\n  display: grid;\n  grid-template-columns: repeat(2, minmax(0, 1fr));\n  gap: 7px;\n  margin-top: 8px;\n}\n.tide-style-option {\n  appearance: none;\n  position: relative;\n  display: flex;\n  flex-direction: column;\n  align-items: flex-start;\n  justify-content: center;\n  gap: 2px;\n  min-width: 0;\n  min-height: 49px;\n  padding: 7px 25px 7px 11px;\n  border: 1px solid transparent;\n  border-radius: 11px;\n  background: var(--surface-2);\n  color: var(--label);\n  font-family: inherit;\n  text-align: left;\n  cursor: pointer;\n  transition: background .15s ease, border-color .15s ease, transform .15s ease;\n}\n.tide-style-option:hover { background: var(--fill); }\n.tide-style-option:active { transform: scale(.99); }\n.tide-style-option strong {\n  display: block;\n  max-width: 100%;\n  overflow: hidden;\n  color: var(--label);\n  font-size: 12.3px;\n  font-weight: 600;\n  line-height: 1.35;\n  white-space: nowrap;\n  text-overflow: ellipsis;\n}\n.tide-style-option span {\n  display: block;\n  max-width: 100%;\n  overflow: hidden;\n  color: var(--label-2);\n  font-size: 10.2px;\n  line-height: 1.4;\n  white-space: nowrap;\n  text-overflow: ellipsis;\n}\n.tide-style-option[aria-checked=\"true\"] {\n  border-color: var(--blue);\n  background: var(--blue-soft);\n}\n.tide-style-option[aria-checked=\"true\"] strong { color: var(--blue); }\n.tide-style-option[aria-checked=\"true\"]::after {\n  content: \"\";\n  position: absolute;\n  top: 50%;\n  right: 10px;\n  width: 5px;\n  height: 9px;\n  margin-top: -6px;\n  border-right: 1.8px solid var(--blue);\n  border-bottom: 1.8px solid var(--blue);\n  transform: rotate(45deg);\n}\n\n.tide-preview-btn {\n  appearance: none;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  gap: 6px;\n  width: calc(100% - 32px);\n  height: 41px;\n  margin: 14px 16px 0;\n  padding: 0 14px;\n  border: 0;\n  border-radius: 11px;\n  background: var(--blue-fill);\n  color: var(--blue-on);\n  font-family: inherit;\n  font-size: 13.5px;\n  font-weight: 600;\n  line-height: 1;\n  cursor: pointer;\n  transition: filter .15s ease, transform .15s ease;\n}\n.tide-preview-btn:hover:not(:disabled) { filter: brightness(1.055); transform: translateY(-1px); }\n.tide-preview-btn:active:not(:disabled) { transform: translateY(0); }\n.tide-preview-btn:disabled { opacity: .42; cursor: not-allowed; }\n.tide-preview-btn .icon { width: 15px; height: 15px; }\n.tide-panel-foot {\n  display: flex;\n  flex-direction: column;\n  gap: 2px;\n  padding: 12px 17px 14px;\n  color: var(--label-2);\n  font-size: 10.5px;\n  line-height: 1.55;\n}\n.tide-panel-foot span { display: flex; align-items: center; gap: 5px; }\n.tide-panel-foot i {\n  display: inline-block;\n  width: 4px;\n  height: 4px;\n  margin: 0 2px;\n  border-radius: 50%;\n  background: currentColor;\n  opacity: .55;\n}\n\n/* --------------------------------------------------------------------------\n   Frame-wide reminder overlay — only the floating popup is interactive\n   -------------------------------------------------------------------------- */\n\n@keyframes tide-pop-in {\n  from { opacity: 0; transform: translateY(-5px) scale(.975); }\n  to { opacity: 1; transform: translateY(0) scale(1); }\n}\n@keyframes tide-dock-in {\n  from { opacity: 0; transform: translateY(8px) scale(.975); }\n  to { opacity: 1; transform: translateY(0) scale(1); }\n}\n@keyframes tide-banner-enter {\n  0% { opacity: 0; transform: translate3d(0, -22px, 0) scale(.95, .9); animation-timing-function: cubic-bezier(.2, .72, .32, 1); }\n  24% { opacity: 1; transform: translate3d(0, -11px, 0) scale(.98, .96); animation-timing-function: cubic-bezier(.5, 0, .82, .35); }\n  43% { opacity: 1; transform: translate3d(0, 4px, 0) scale(1.014, .975); animation-timing-function: cubic-bezier(.22, .7, .3, 1); }\n  59% { opacity: 1; transform: translate3d(0, -3px, 0) scale(.991, 1.014); animation-timing-function: cubic-bezier(.4, 0, .7, .45); }\n  74% { opacity: 1; transform: translate3d(0, 1.4px, 0) scale(1.005, .994); animation-timing-function: cubic-bezier(.3, .66, .4, 1); }\n  87% { opacity: 1; transform: translate3d(0, -.6px, 0) scale(.998, 1.003); animation-timing-function: ease-out; }\n  100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1, 1); }\n}\n@keyframes tide-banner-leave {\n  0% { opacity: 1; transform: translate3d(0, 0, 0) scale(1, 1); animation-timing-function: cubic-bezier(.3, .05, .55, .6); }\n  18% { opacity: 1; transform: translate3d(0, 4px, 0) scale(1.01, .98); animation-timing-function: cubic-bezier(.22, .72, .3, 1); }\n  100% { opacity: 0; transform: translate3d(0, -62px, 0) scale(.94, .88); }\n}\n/* The app tile drops from above the banner, overshoots, squashes on impact,\n   rebounds/stretches several times like jelly, then rests. */\n@keyframes tide-banner-icon-jelly-in {\n  0% { opacity: 0; transform: translate3d(0, -38px, 0) scale(.64, .82); animation-timing-function: cubic-bezier(.45, .05, .8, .5); }\n  14% { opacity: 1; transform: translate3d(0, -18px, 0) scale(.82, .94); animation-timing-function: cubic-bezier(.4, 0, .8, .55); }\n  32% { opacity: 1; transform: translate3d(0, 6px, 0) scale(1.16, .82); animation-timing-function: cubic-bezier(.2, .72, .35, 1); }\n  48% { opacity: 1; transform: translate3d(0, -8px, 0) scale(.88, 1.14); animation-timing-function: cubic-bezier(.45, 0, .8, .55); }\n  63% { opacity: 1; transform: translate3d(0, 4px, 0) scale(1.085, .92); animation-timing-function: cubic-bezier(.2, .72, .38, 1); }\n  77% { opacity: 1; transform: translate3d(0, -2.5px, 0) scale(.96, 1.04); animation-timing-function: cubic-bezier(.4, 0, .7, .5); }\n  90% { opacity: 1; transform: translate3d(0, 1px, 0) scale(1.02, .985); animation-timing-function: ease-out; }\n  100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1, 1); }\n}\n/* Dismissal retraces the same vertical track upward, with a little crouch,\n   stretch on launch and spring shrinkage as it retracts behind the top edge. */\n@keyframes tide-banner-icon-jelly-out {\n  0% { opacity: 1; transform: translate3d(0, 0, 0) scale(1, 1); animation-timing-function: cubic-bezier(.3, .05, .55, .6); }\n  16% { opacity: 1; transform: translate3d(0, 4px, 0) scale(1.14, .86); animation-timing-function: cubic-bezier(.22, .72, .3, 1); }\n  34% { opacity: 1; transform: translate3d(0, -7px, 0) scale(.88, 1.15); animation-timing-function: cubic-bezier(.25, .5, .4, 1); }\n  62% { opacity: 1; transform: translate3d(0, -25px, 0) scale(.78, .9); animation-timing-function: cubic-bezier(.4, 0, .8, .6); }\n  100% { opacity: 0; transform: translate3d(0, -44px, 0) scale(.64, .78); }\n}\n@keyframes tide-banner-dot-in {\n  0% { transform: scale(.35); opacity: .35; }\n  55% { transform: scale(1.65); opacity: 1; }\n  100% { transform: scale(1); opacity: 1; }\n}\n\n.tide-root.tide-overlay {\n  position: fixed;\n  inset: 0;\n  z-index: 60;\n  overflow: hidden;\n  color-scheme: light;\n  pointer-events: none;\n}\n.tide-root.tide-overlay[data-tide-scheme=\"dark\"] { color-scheme: dark; }\n.tide-root.tide-footer.tide-sidebar-card {\n  display: block;\n  width: 100%;\n  height: auto;\n  min-height: 0;\n  margin: 0;\n  color: inherit;\n  font-family: inherit;\n  cursor: default;\n}\n.tide-sidebar-widget {\n  width: 100%;\n  border-radius: 27px;\n  pointer-events: auto;\n  cursor: pointer;\n  /* No entrance animation: the themed sidebar re-renders around it often. */\n  animation: none;\n}\n.tide-sidebar-widget .pop-widget {\n  width: 100%;\n  height: auto;\n  aspect-ratio: 284 / 228;\n  padding: 15px 16px 14px;\n  cursor: pointer;\n  transition: filter .18s ease, box-shadow .18s ease;\n}\n.tide-sidebar-widget .widget-bottom { gap: 6px; }\n.tide-sidebar-widget .widget-count { font-size: 24px; }\n.tide-sidebar-widget .widget-next { font-size: 11.5px; }\n.tide-sidebar-widget .pop-hud {\n  width: 100%;\n  max-width: none;\n  cursor: pointer;\n  transition: filter .18s ease, box-shadow .18s ease;\n}\n.tide-sidebar-widget:hover .pop-hud {\n  transform: none;\n  filter: brightness(1.055);\n}\n.tide-sidebar-widget[data-open] .pop-hud {\n  box-shadow: 0 0 0 2px rgba(255, 255, 255, .25), var(--hud-shadow);\n}\n.tide-sidebar-hud.is-unknown .hud-icon {\n  background: rgba(255, 255, 255, .14);\n  color: var(--hud-text);\n  font-family: var(--display-font);\n  font-size: 16px;\n  font-weight: 650;\n}\n.tide-sidebar-hud.is-unknown .hud-count { font-size: 24px; }\n.tide-sidebar-widget:hover .pop-widget {\n  transform: none;\n  filter: brightness(1.025);\n  box-shadow: 0 8px 24px rgba(0, 0, 0, .13);\n}\n.tide-sidebar-widget[data-open] .pop-widget {\n  box-shadow: 0 0 0 2px var(--surface), 0 0 0 4px var(--separator-strong), 0 8px 24px rgba(0, 0, 0, .13);\n}\n.tide-sidebar-widget .pop-widget.is-unknown {\n  border: 1px solid var(--separator);\n  background: var(--surface-2);\n  color: var(--label);\n}\n.tide-sidebar-widget .pop-widget.is-unknown .widget-state,\n.tide-sidebar-widget .pop-widget.is-unknown .widget-sub,\n.tide-sidebar-widget .pop-widget.is-unknown .widget-app,\n.tide-sidebar-widget .pop-widget.is-unknown .widget-now { color: var(--label); }\n.tide-sidebar-widget .pop-widget.is-unknown .widget-state { font-size: 30px; }\n.tide-sidebar-widget .pop-widget.is-unknown .widget-count { font-size: 21px; color: var(--label-2); }\n.tide-dock-unknown-mark {\n  display: grid;\n  place-items: center;\n  width: 82px;\n  height: 82px;\n  border: 6px solid var(--fill);\n  border-radius: 50%;\n  color: var(--label-2);\n  font-family: var(--display-font);\n  font-size: 25px;\n  font-weight: 650;\n  line-height: 1;\n}\n.tide-alert-scrim {\n  position: absolute;\n  inset: 0;\n  z-index: 0;\n  background: rgba(0, 0, 0, .14);\n  pointer-events: auto;\n}\n.tide-root[data-tide-scheme=\"dark\"] .tide-alert-scrim { background: rgba(0, 0, 0, .34); }\n.tide-popup-position {\n  position: fixed;\n  z-index: 1;\n  width: min(var(--tide-popup-width), calc(100vw - 24px));\n  pointer-events: auto;\n  animation: tide-pop-in .24s var(--ease) both;\n  transform-origin: center;\n}\n.tide-pos-banner {\n  --tide-popup-width: 386px;\n  top: 48px;\n  right: 20px;\n  transform-origin: top center;\n  will-change: transform, opacity;\n  backface-visibility: hidden;\n  contain: layout style;\n  animation: tide-banner-enter .62s linear both;\n}\n.tide-pos-banner.is-leaving {\n  animation: tide-banner-leave .38s linear both;\n  pointer-events: none;\n}\n.tide-pos-banner .pop-banner {\n  border-width: 1px;\n  /* Opaque phase fills do not need backdrop blur; skipping it keeps the\n     spring animation on the GPU compositor and avoids per-frame re-blurring. */\n  -webkit-backdrop-filter: none;\n  backdrop-filter: none;\n  transition: transform .2s var(--ease);\n}\n.tide-pos-banner.is-leaving .pop-banner {\n  pointer-events: none;\n  transition: none;\n}\n.tide-pos-banner .pop-banner:hover {\n  transform: translateY(-1px);\n}\n.tide-pos-banner.is-leaving .pop-banner:hover {\n  transform: none;\n}\n.tide-pos-banner .pop-banner .app-icon {\n  transform-origin: center bottom;\n  will-change: transform, opacity;\n  backface-visibility: hidden;\n  contain: layout paint;\n  animation: tide-banner-icon-jelly-in .88s linear .08s both;\n}\n.tide-pos-banner.is-leaving .pop-banner .app-icon {\n  animation: tide-banner-icon-jelly-out .4s linear both;\n}\n.tide-pos-banner .pop-banner .banner-phase i {\n  display: block;\n  will-change: transform;\n  animation: tide-banner-dot-in .6s cubic-bezier(.2, .75, .3, 1) .17s both;\n}\n\n/* The floating reminder itself is phase-colored: emerald = off-peak, amber = peak.\n   Dark ink on the bright fills keeps contrast high in both DSH color schemes. */\n.tide-pos-banner .pop-banner[data-phase=\"valley\"] {\n  border-color: rgba(5, 68, 31, .22);\n  background: var(--valley-fill);\n  color: var(--valley-glyph);\n  box-shadow: 0 14px 30px -14px rgba(0, 82, 38, .68), 0 3px 9px rgba(0, 0, 0, .16);\n}\n.tide-pos-banner .pop-banner[data-phase=\"peak\"] {\n  border-color: rgba(101, 46, 0, .24);\n  background: var(--peak-fill);\n  color: var(--peak-glyph);\n  box-shadow: 0 14px 30px -14px rgba(161, 78, 0, .62), 0 3px 9px rgba(0, 0, 0, .16);\n}\n.tide-pos-banner .pop-banner[data-phase] .app-icon {\n  background: rgba(0, 0, 0, .13);\n  color: inherit;\n}\n.tide-pos-banner .pop-banner[data-phase] .banner-meta strong,\n.tide-pos-banner .pop-banner[data-phase] .banner-title,\n.tide-pos-banner .pop-banner[data-phase] .banner-body,\n.tide-pos-banner .pop-banner[data-phase] .banner-body b {\n  color: inherit;\n}\n.tide-pos-banner .pop-banner[data-phase] .banner-meta time {\n  color: inherit;\n  opacity: .62;\n}\n.tide-pos-banner .pop-banner[data-phase] .banner-phase {\n  background: rgba(0, 0, 0, .12);\n  color: inherit;\n}\n.tide-pos-banner .pop-banner[data-phase] .banner-phase i {\n  background: currentColor;\n}\n.tide-pos-banner .pop-banner[data-phase] .pop-close {\n  background: rgba(0, 0, 0, .07);\n  color: inherit;\n  opacity: .76;\n}\n.tide-pos-banner .pop-banner[data-phase] .pop-close:hover {\n  background: rgba(0, 0, 0, .16);\n  color: inherit;\n  opacity: 1;\n}\n.tide-pos-banner .pop-banner[data-phase] .banner-body { opacity: .8; }\n.tide-pos-banner .pop-banner[data-phase] .banner-body b { opacity: 1; }\n\n@media (prefers-reduced-motion: reduce) {\n  .tide-pos-banner { animation-duration: .14s; }\n  .tide-pos-banner.is-leaving { animation-duration: .12s; }\n  .tide-pos-banner .pop-banner .app-icon,\n  .tide-pos-banner.is-leaving .pop-banner .app-icon,\n  .tide-pos-banner .pop-banner .banner-phase i { animation: none; }\n}\n.tide-pos-popover { --tide-popup-width: 308px; top: 24px; right: 24px; transform-origin: top right; }\n.tide-pos-capsule { --tide-popup-width: 318px; top: 14px; left: 50%; translate: -50% 0; transform-origin: top center; }\n.tide-pos-alert { --tide-popup-width: 276px; top: 50%; left: 50%; translate: -50% -50%; transform-origin: center; }\n.tide-pos-live { --tide-popup-width: 372px; bottom: 28px; left: 50%; translate: -50% 0; transform-origin: bottom center; }\n.tide-pos-widget { --tide-popup-width: 284px; right: 24px; bottom: 24px; transform-origin: bottom right; }\n.tide-pos-sheet { --tide-popup-width: 322px; bottom: 24px; left: 50%; translate: -50% 0; transform-origin: bottom center; }\n.tide-pos-hud { --tide-popup-width: 226px; top: 50%; left: 50%; translate: -50% -50%; transform-origin: center; }\n\n.tide-popup-position .popup { cursor: pointer; }\n.tide-popup-position .pop-close,\n.tide-popup-position button { cursor: pointer; }\n.tide-overlay .live-fill,\n.tide-overlay .hud-fill { transition: width .45s linear; }\n.tide-overlay .ring-value { transition: stroke-dashoffset .45s linear; }\n.tide-overlay .tide-count.is-long {\n  display: inline-block;\n  font-size: .8em;\n  letter-spacing: -.035em;\n}\n\n@media (max-width: 680px) {\n  .tide-pos-banner,\n  .tide-pos-popover { top: 10px; right: 10px; }\n  .tide-pos-widget { right: 10px; bottom: 12px; }\n  .tide-pos-live,\n  .tide-pos-sheet { bottom: 12px; }\n  .tide-pos-capsule { top: 10px; }\n}\n@media (max-width: 380px) {\n  .tide-panel-heading strong { font-size: 15px; }\n  .tide-status-clock strong { font-size: 20px; }\n  .tide-style-option { min-height: 46px; }\n}\n@media (prefers-reduced-motion: reduce) {\n  .tide-popup-position,\n  .tide-settings-panel,\n  .tide-switch-thumb,\n  .tide-overlay .live-fill,\n  .tide-overlay .hud-fill,\n  .tide-overlay .ring-value,\n  .tide-status-fill {\n    animation-duration: .001ms !important;\n    transition-duration: .001ms !important;\n  }\n}\n";
    const POPUP_INTERVAL_MS = 500;
    const POPUP_EXIT_MS = 460;

    const SYMBOL_SPRITE = [
      '<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true" focusable="false"><defs>',
      '<symbol id="i-wave" viewBox="0 0 24 24"><path d="M2.6 9.5c2.2-2.4 4.4-2.4 6.6 0s4.4 2.4 6.6 0 4.3-2.4 6.6 0" fill="none" stroke="currentColor" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round"/><path d="M2.6 15c2.2-2.4 4.4-2.4 6.6 0s4.4 2.4 6.6 0 4.3-2.4 6.6 0" fill="none" stroke="currentColor" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round"/></symbol>',
      '<symbol id="i-sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2.1"/><path d="M12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3 7.05 7.05M16.95 16.95 18.7 18.7M18.7 5.3 16.95 7.05M7.05 16.95 5.3 18.7" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/></symbol>',
      '<symbol id="i-close" viewBox="0 0 24 24"><path d="M6.2 6.2 17.8 17.8M17.8 6.2 6.2 17.8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></symbol>',
      '<symbol id="i-info" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 10.8v5.3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="7.5" r="1.15" fill="currentColor"/></symbol>',
      '</defs></svg>'
    ].join("");

    function glyph(name) {
      return h("svg", { className: "icon", viewBox: "0 0 24 24", "aria-hidden": "true" },
        h("use", { href: `#i-${name}` }));
    }
    function sprite() {
      return h("span", {
        className: "tide-symbol-sprite",
        style: { position: "absolute", width: 0, height: 0, overflow: "hidden" },
        "aria-hidden": "true",
        dangerouslySetInnerHTML: { __html: SYMBOL_SPRITE }
      });
    }
    function useTide(controller) {
      const [view, setView] = useState(() => controller.getState());
      useEffect(() => controller.subscribe(setView), [controller]);
      return view;
    }
    function useTideScheme(props) {
      const useTheme = props.useTheme;
      const scheme = typeof useTheme === "function"
        ? useTheme(snapshot => snapshot && snapshot.active ? snapshot.active.colorScheme : "light")
        : "light";
      return scheme === "dark" ? "dark" : "light";
    }
    function statusAccessibility(view) {
      const snapshot = view.snapshot;
      if (snapshot.state === "unknown") return "规则待更新，点击打开提醒设置";
      const remain = engine.remainingUntil(snapshot, snapshot.nextTransition);
      const next = engine.stateName(engine.opposite(snapshot.state));
      return `当前${engine.stateName(snapshot.state)}，距${next} ${engine.fmtHuman(remain)}，点击打开提醒设置`;
    }

    function SettingsPanel({ view, onClose }) {
      const controller = view.controller;
      const snapshot = view.snapshot;
      const phase = snapshot.state;
      const unknown = phase === "unknown";
      const peak = phase === "peak";
      const name = engine.stateName(phase);
      const nextName = engine.stateName(engine.opposite(phase));
      const remain = unknown ? 0 : engine.remainingUntil(snapshot, snapshot.nextTransition);
      const count = unknown ? "待更新" : engine.fmtCount(remain);
      const duration = unknown ? 0 : snapshot.intervalEnd - snapshot.intervalStart;
      const progress = duration > 0 ? Math.max(0, Math.min(100, ((view.nowMs - snapshot.intervalStart) / duration) * 100)) : 0;
      const at = unknown ? "" : engine.boundaryLabel(snapshot.nextTransition, view.nowMs);
      const start = unknown ? "" : engine.boundaryLabel(snapshot.intervalStart, view.nowMs);
      const subline = unknown ? "暂不推断今天的时段" : `API ${engine.officialName(phase)} · 单价为${nextName}的 ${peak ? "2 倍" : "5 折"}`;

      const heading = h("div", { key: "heading", className: "tide-settings-head" },
        h("span", { className: "tide-panel-appicon", "aria-hidden": "true" }, glyph("wave")),
        h("div", { className: "tide-panel-heading" },
          h("strong", null, "DeepSeek 潮汐"),
          h("span", null, "提醒设置")),
        h("button", { type: "button", className: "tide-panel-close", "aria-label": "关闭潮汐设置", onClick: onClose }, glyph("close")));

      const status = h("section", {
        key: "status",
        className: `tide-status-card${unknown ? " is-unknown" : ""}`,
        "data-phase": unknown ? undefined : phase,
        "aria-label": "当前时段"
      },
        h("div", { className: "tide-status-top" },
          h("span", { className: "tide-status-icon", "aria-hidden": "true" }, glyph(peak ? "sun" : "wave")),
          h("div", { className: "tide-status-heading" },
            h("strong", { className: "tide-status-name" }, name)),
          unknown ? null : h("div", { className: "tide-status-clock" },
            h("span", null, `距下次${nextName}`),
            h("strong", null, count))),
        h("span", { className: "tide-status-sub" }, subline),
        unknown ? null : h("div", { className: "tide-status-long" },
          h("div", { className: "tide-status-track", "aria-hidden": "true" },
            h("span", { className: "tide-status-fill", style: { width: `${progress.toFixed(2)}%` } })),
          h("div", { className: "tide-status-legend" },
            h("span", null, h("b", null, start), ` ${name}开始`),
            h("span", null, h("b", null, at), ` ${nextName}开始`))),
        h("p", { className: "tide-status-reason" }, snapshot.why));

      const toggle = h("div", { className: "tide-setting-group" },
        h("div", { className: "tide-setting-copy" },
          h("strong", null, "切换时提醒"),
          h("span", null, "进入峰期或谷期时弹出通知，同时响一声提示音")),
        h("button", {
          type: "button",
          className: "tide-switch",
          role: "switch",
          "aria-checked": view.prefs.remindersEnabled,
          "aria-label": "切换时提醒",
          onClick: () => controller.setRemindersEnabled(!view.prefs.remindersEnabled)
        }, h("span", { className: "tide-switch-thumb", "aria-hidden": "true" })));

      const styleHeading = h("div", { className: "tide-section-heading" },
        h("strong", null, "常驻卡片"),
        h("span", null, "选择侧栏底部卡片的样式，立即生效"));
      const styleGrid = h("div", { className: "tide-style-grid", role: "radiogroup", "aria-label": "常驻卡片样式" },
        DOCK_STYLE_OPTIONS.map(option => h("button", {
          key: option.id,
          type: "button",
          className: "tide-style-option",
          role: "radio",
          "aria-checked": view.prefs.style === option.id,
          "data-tide-style": option.id,
          title: option.hint,
          onClick: () => controller.setStyle(option.id)
        },
          h("strong", null, option.name),
          h("span", null, option.hint))));

      const preview = h("button", {
        key: "preview",
        type: "button",
        className: "tide-preview-btn",
        disabled: unknown,
        title: unknown ? "规则未覆盖今天，暂时不能预览" : "预览进入当前时段时的切换通知横幅与提示音（不改变常驻卡片）",
        onClick: () => controller.preview()
      }, glyph("info"), h("span", null, "预览切换提醒"));

      const foot = h("div", { key: "foot", className: "tide-panel-foot" },
        h("span", null, `规则包 ${engine.RULES.id} · 覆盖至 ${engine.RULES.coverageTo}`),
        h("span", null, "本地计时与合成提示音 · 不联网、不读取账号、不调用模型"));

      return [heading, status,
        h("div", { key: "settings", className: "tide-settings-body" }, toggle,
          h("section", { className: "tide-style-section" }, styleHeading, styleGrid)),
        preview, foot];
    }

    function createTidePlugin(ctx) {
      let storage = null;
      try { storage = window.localStorage; } catch (_) { /* storage disabled */ }
      const controller = new TideController({ storage, now: () => Date.now() });
      const notificationSound = createNotificationSound(window);

      function TideSidebar(props) {
        const scheme = useTideScheme(props);
        const Portal = props.useDocumentPortal();
        const tide = useTide(controller);
        const rootRef = useRef(null);
        const panelRef = useRef(null);
        const ambientHtmlRef = useRef({ key: "", html: "" });
        const [anchor, setAnchor] = useState({ left: 16, bottom: 240 });
        const ambientKey = `${tide.prefs.style}:${tide.snapshot.state}`;

        // Rebuild the card's markup only when its skin or phase changes.
        // Per-tick countdown/progress updates patch existing text/style nodes,
        // so the themed sidebar never sees a replaced DOM subtree each second.
        if (ambientHtmlRef.current.key !== ambientKey) {
          const ambient = renderAmbientWidget(tide.snapshot, tide.prefs.style);
          ambientHtmlRef.current = { key: ambientKey, html: ambient ? ambient.html : "" };
        }

        useLayoutEffect(() => {
          const root = rootRef.current;
          if (!root || tide.snapshot.state === "unknown") return;
          const info = buildPopupInfo(tide.snapshot);
          if (!info) return;
          const setText = (selector, value) => {
            const node = root.querySelector(selector);
            if (node && node.textContent !== value) node.textContent = value;
          };
          if (tide.prefs.style === "hud") {
            setText(".hud-count", info.count);
            const fill = root.querySelector(".hud-fill");
            if (fill) {
              const width = `${info.progress}%`;
              if (fill.style.width !== width) fill.style.width = width;
            }
            const meta = root.querySelectorAll(".hud-meta > span");
            if (meta[1]) {
              const value = `${info.at} 开始`;
              if (meta[1].textContent !== value) meta[1].textContent = value;
            }
          } else {
            setText(".widget-count", info.count);
            setText(".widget-next", `${info.at} 开始`);
            const ring = root.querySelector(".ring-value");
            if (ring) {
              const circumference = 2 * Math.PI * 34;
              const offset = (circumference * (1 - Number(info.progress) / 100)).toFixed(2);
              if (ring.getAttribute("stroke-dashoffset") !== offset) ring.setAttribute("stroke-dashoffset", offset);
            }
          }
        });

        useLayoutEffect(() => {
          if (!tide.panelOpen) return undefined;
          const update = () => {
            const root = rootRef.current;
            if (!root) return;
            const rect = root.getBoundingClientRect();
            const width = Math.min(360, window.innerWidth - 24);
            const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
            const bottom = Math.max(12, window.innerHeight - rect.top + 10);
            setAnchor({ left, bottom });
          };
          update();
          window.addEventListener("resize", update);
          return () => window.removeEventListener("resize", update);
        }, [tide.panelOpen]);

        useEffect(() => {
          if (!tide.panelOpen) return undefined;
          const onPointer = event => {
            const insideCard = rootRef.current && rootRef.current.contains(event.target);
            const insidePanel = panelRef.current && panelRef.current.contains(event.target);
            if (!insideCard && !insidePanel) controller.closePanel();
          };
          const onKey = event => {
            if (event.key === "Escape") controller.closePanel();
          };
          document.addEventListener("pointerdown", onPointer, true);
          document.addEventListener("keydown", onKey);
          return () => {
            document.removeEventListener("pointerdown", onPointer, true);
            document.removeEventListener("keydown", onKey);
          };
        }, [tide.panelOpen]);

        let panel = null;
        if (tide.panelOpen) {
          panel = h(Portal, { key: "tide-portal" },
            h("div", { className: "tide-root tide-settings-portal", "data-tide-scheme": scheme },
              h("div", {
                ref: panelRef,
                className: "tide-settings-panel",
                role: "dialog",
                "aria-label": "DeepSeek 潮汐提醒设置",
                style: { left: anchor.left, bottom: anchor.bottom, maxHeight: `calc(100vh - ${anchor.bottom + 12}px)` }
              }, h(SettingsPanel, { view: Object.assign({ controller }, tide), onClose: () => controller.closePanel() }))));
        }

        return h(React.Fragment, null,
          h("style", { key: "tide-style" }, CSS),
          h("div", {
            ref: rootRef,
            className: "tide-root tide-footer tide-sidebar-card",
            "data-tide-scheme": scheme
          },
            sprite(),
            ambientHtmlRef.current.html ? h("div", {
              className: "tide-sidebar-widget",
              "data-open": tide.panelOpen ? "" : undefined,
              title: "DeepSeek 潮汐 · 点击打开提醒设置",
              onClick: () => {
                if (controller.getState().popup) controller.dismissPopup();
                controller.togglePanel();
              },
              dangerouslySetInnerHTML: { __html: ambientHtmlRef.current.html }
            }) : null),
          panel);
      }

      function TideOverlayPopup(props) {
        const scheme = useTideScheme(props);
        const tide = useTide(controller);
        const popup = tide.popup;
        const popupRef = useRef(null);
        const cacheRef = useRef({ id: null, html: "", style: null });
        const exitTimerRef = useRef(null);
        const [, refreshExit] = useState(0);

        // Materialize the notification only when a new reminder starts.
        // Ticks afterwards update just the countdown text node, so the icon,
        // its jelly spring and the phase dot never restart every second.
        if (popup && cacheRef.current.id !== popup.id) {
          const rendered = renderPopup(REMINDER_POPUP_STYLE, tide.snapshot);
          cacheRef.current = rendered
            ? { id: popup.id, html: rendered.html, style: rendered.style }
            : { id: popup.id, html: "", style: null };
        }
        const cached = cacheRef.current;
        const leaving = !popup && cached.id !== null;

        useLayoutEffect(() => {
          if (!popup || !popupRef.current) return;
          const info = buildPopupInfo(tide.snapshot);
          if (!info) return;
          const num = popupRef.current.querySelector(".banner-body .num");
          if (!num) return;
          if (num.textContent !== info.count) num.textContent = info.count;
          const long = info.count.length > 8;
          if (num.classList.contains("is-long") !== long) num.classList.toggle("is-long", long);
        });

        useEffect(() => {
          if (!popup) return undefined;
          // One chime per popup, whether it came from a real boundary or from
          // the preview button. Re-renders during the same popup stay silent.
          notificationSound.play();
          const onKey = event => {
            if (event.key === "Escape") controller.dismissPopup();
          };
          document.addEventListener("keydown", onKey);
          return () => document.removeEventListener("keydown", onKey);
        }, [popup && popup.id]);

        useEffect(() => {
          if (popup) {
            if (exitTimerRef.current !== null) {
              window.clearTimeout(exitTimerRef.current);
              exitTimerRef.current = null;
            }
            return undefined;
          }
          if (cached.id === null || !cached.html) return undefined;
          // Keep the same DOM mounted through the spring-back exit. The
          // controller has already dismissed logically; pointer input is off.
          exitTimerRef.current = window.setTimeout(() => {
            exitTimerRef.current = null;
            cacheRef.current = { id: null, html: "", style: null };
            refreshExit(value => value + 1);
          }, POPUP_EXIT_MS);
          return () => {
            if (exitTimerRef.current !== null) {
              window.clearTimeout(exitTimerRef.current);
              exitTimerRef.current = null;
            }
          };
        }, [popup && popup.id]);

        if (!cached.id || !cached.html) return null;

        const onClick = event => {
          if (event.target.closest("[data-dismiss]")) {
            controller.dismissPopup();
            return;
          }
          if (event.target.closest('[data-action="details"]')) {
            controller.openPanelFromPopup();
            return;
          }
          if (event.target.closest(".popup")) controller.openPanelFromPopup();
        };

        return h(React.Fragment, null,
          h("style", { key: "tide-style" }, CSS),
          h("div", {
            className: "tide-root tide-overlay",
            "data-tide-scheme": scheme,
            "data-tide-style": cached.style,
            "aria-live": leaving ? "off" : "assertive",
            onClick: leaving ? undefined : onClick
          },
            sprite(),
            cached.style === "alert" ? h("div", { className: "tide-alert-scrim", "data-dismiss": "", "aria-hidden": "true" }) : null,
            h("div", {
              key: cached.id,
              ref: popupRef,
              className: `tide-popup-position tide-pos-${cached.style}${leaving ? " is-leaving" : ""}`,
              "aria-hidden": leaving ? "true" : undefined,
              dangerouslySetInnerHTML: { __html: cached.html }
            })));
      }

      ctx.effect(() => {
        controller.tick();
        const timer = window.setInterval(() => controller.tick(), POPUP_INTERVAL_MS);
        // Chromium allows audio after a user gesture. Unlock on any pointer or
        // key interaction so a later timer-driven boundary can still chime.
        const unlock = () => notificationSound.prime();
        document.addEventListener("pointerdown", unlock, { capture: true, passive: true });
        document.addEventListener("keydown", unlock, { capture: true });
        return () => {
          window.clearInterval(timer);
          document.removeEventListener("pointerdown", unlock, { capture: true });
          document.removeEventListener("keydown", unlock, { capture: true });
          notificationSound.dispose();
        };
      }, "tide-reminder: local clock");

      ctx.slots.inject("sidebar.footer.action", () => ctx.slots.register({
        name: "sidebar.footer.action",
        id: "tide-reminder",
        order: 20,
        label: "DeepSeek 潮汐"
      }, TideSidebar));

      ctx.slots.inject("shell.overlay", () => ctx.slots.register({
        name: "shell.overlay",
        id: "tide-reminder.overlay",
        order: 20
      }, TideOverlayPopup));
    }

    return {
      inject: ["slots", "theme"],
      apply: createTidePlugin
    };
  }
});
