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
