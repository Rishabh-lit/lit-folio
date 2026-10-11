"use client";

/** A soft two-note chime made with the Web Audio API (no sound file). Browsers only allow sound after the
 *  person has interacted with the page, so the audio context is unlocked on the first click or key press. */
let ctx: AudioContext | null = null;

function context() {
  if (typeof window === "undefined") return null;
  ctx ??= new AudioContext();
  return ctx;
}

if (typeof window !== "undefined") {
  const unlock = () => { void context()?.resume(); };
  window.addEventListener("pointerdown", unlock, { once: true, capture: true });
  window.addEventListener("keydown", unlock, { once: true, capture: true });
}

export function chime() {
  try {
    const ac = context();
    if (!ac) return;
    if (ac.state === "suspended") void ac.resume();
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
  } catch {
    // sound is a nice-to-have; never break the page over it
  }
}
