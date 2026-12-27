# Changelog

All notable changes to DeepSeek 潮汐提醒 are recorded here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.1.0] - 2026-12-27

First public release.

### Added

- A client-only DeepSeek Harness plugin (`@local/dsh-tide-reminder`) for DSH `0.3.0-rc.5`.
- Local Beijing-time peak / valley classification with official published pricing windows:
  weekdays 09:00–12:00 and 14:00–18:00 are peak, all other times are valley.
- Built-in mainland China statutory holiday rules for 2026 and 2027, with an honest
  "rules need updating" state outside the covered date range.
- Two persistent sidebar cards: **精致HuD** (emerald / amber solid card with ring progress)
  and **简约HuD** (dark compact card with large countdown and thin progress bar).
- Click-to-open status and settings panel with reminder switch, card selection and preview.
- Independent top-right transition reminder banner: emerald for entering valley,
  amber for entering peak, with a sun / wave icon and a clean two-line message.
- Vertical jelly-spring icon arrival, damped bounce, and upward retract exit animation,
  with reduced-motion fallback and compositor-friendly transforms.
- Soft synthesized three-note notification chime using local Web Audio; no audio assets,
  network requests or native OS automation.
- Offline, dependency-free Node test suite covering rules, controller transitions,
  popup templates, card preferences, animation constraints and sound fallbacks.

### Fixed during development

- Opening settings no longer changes DSH's sidebar footer layout under themes that
  react to dialog descendants; the settings surface is rendered with `useDocumentPortal`.
- Countdown updates patch existing DOM nodes instead of rewriting the card / popup markup,
  eliminating once-per-second animation restarts and flicker.
- The reminder banner clears the Windows title-bar controls and keeps a pure vertical
  motion path.

### Documentation

- Refined the README preview illustration: centered the wave glyph inside its app tile,
  rebuilt the sun rays symmetrically, moved the widget progress ring clear of the header
  badge, balanced the countdown and target time, and published the editable SVG source
  alongside the rendered PNG.

[0.1.0]: https://github.com/hutaodog/dsh-tide-reminder/releases/tag/v0.1.0
