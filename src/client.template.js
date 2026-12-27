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
      /*__ENGINE__*/
      return module.exports;
    })();
    /* __OPTIONS_MODULE__ */
    const optionsModule = (() => {
      const module = { exports: {} };
      const exports = module.exports;
      /*__OPTIONS__*/
      return module.exports;
    })();
    /* __CONTROLLER_MODULE__ */
    const controllerModule = ((require) => {
      const module = { exports: {} };
      const exports = module.exports;
      /*__CONTROLLER__*/
      return module.exports;
    })(id => id === "./engine.cjs" ? engineModule : id === "./options.cjs" ? optionsModule : null);
    /* __POPUPS_MODULE__ */
    const popupsModule = ((require) => {
      const module = { exports: {} };
      const exports = module.exports;
      /*__POPUPS__*/
      return module.exports;
    })(id => id === "./engine.cjs" ? engineModule : null);
    /* __SOUND_MODULE__ */
    const soundModule = (() => {
      const module = { exports: {} };
      const exports = module.exports;
      /*__SOUND__*/
      return module.exports;
    })();

    const { TideController } = controllerModule;
    const { DOCK_STYLE_OPTIONS, REMINDER_POPUP_STYLE } = optionsModule;
    const { renderPopup, renderAmbientWidget, buildPopupInfo } = popupsModule;
    const { createNotificationSound } = soundModule;
    const engine = engineModule;
    const CSS = /*__CSS__*/"";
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
