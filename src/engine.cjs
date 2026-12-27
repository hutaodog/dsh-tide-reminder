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
