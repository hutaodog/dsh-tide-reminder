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
