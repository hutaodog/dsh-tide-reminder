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
