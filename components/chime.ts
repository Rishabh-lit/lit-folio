"use client";

/** A soft two-note chime made with the Web Audio API (no sound file).
 *
 *  Browsers only allow sound after the person has interacted with the page, and may pause audio later
 *  (sleep, headphones, long-idle tabs, Safari "interrupted"). So:
 *  - the audio context is created and resumed inside a real click/key/touch, on every interaction (cheap);
 *  - a chime that can't play right now is kept and played on the next interaction within a minute;
 *  - `soundBlocked()` is true only when a chime was actually missed, so the UI can say "click to hear it";
 *  - on page load we try to start audio right away (some browsers allow it for sites you use often). */
let ctx: AudioContext | null = null;
let pendingSince = 0;
const listeners = new Set<() => void>();

const notify = () => listeners.forEach((fn) => fn());

function running() {
  return ctx?.state === "running";
}

/** True when a chime couldn't play because the browser hasn't allowed sound yet (needs one click). */
export function soundBlocked() {
  return pendingSince > 0 && !running();
}

/** Subscribe to changes of `soundBlocked()`. */
export function onSoundState(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

function play(ac: AudioContext) {
  const start = ac.currentTime + 0.02;
  [880, 1318.5].forEach((freq, i) => {
    const t = start + i * 0.13;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.12, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    osc.connect(gain).connect(ac.destination);
    osc.start(t);
    osc.stop(t + 0.5);
  });
}

function create() {
  ctx = new AudioContext();
  ctx.addEventListener("statechange", notify);
  return ctx;
}

if (typeof window !== "undefined") {
  const unlock = async () => {
    try {
      const ac = ctx ?? create();
      if (ac.state !== "running") await ac.resume();
      if (running() && pendingSince && Date.now() - pendingSince < 60_000) play(ac);
      pendingSince = 0;
    } catch {
      // still blocked; try again on the next interaction
    }
    notify();
  };
  for (const type of ["pointerdown", "keydown", "touchstart"]) window.addEventListener(type, unlock, { capture: true, passive: true });
  // Try to start audio straight away; browsers that require a click simply keep it paused until then.
  try {
    void create().resume().catch(() => {});
  } catch {
    // no Web Audio support
  }
}

export async function chime() {
  try {
    // Without an earlier click a new context starts suspended; it's resumed on the next interaction.
    const ac = ctx ?? create();
    if (ac.state !== "running") await ac.resume().catch(() => {});
    if (running()) {
      play(ac);
      pendingSince = 0;
    } else {
      pendingSince = Date.now();
    }
  } catch {
    // sound is a nice-to-have; never break the page over it
  }
  notify();
}
