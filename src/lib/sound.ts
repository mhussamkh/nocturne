// Tiny synthesized sound design: no audio files, all Web Audio.
let ctx: AudioContext | null = null;

function ac() {
  if (!ctx) {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function master(c: AudioContext, gain = 0.5) {
  const g = c.createGain();
  g.gain.value = gain;
  g.connect(c.destination);
  return g;
}

function tone(c: AudioContext, out: AudioNode, freq: number, at: number, dur: number, peak: number, type: OscillatorType = 'sine') {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + dur + 0.05);
}

export const sounds = {
  /** Soft glassy chime for phase changes. */
  chime() {
    const c = ac();
    if (!c) return;
    const out = master(c, 0.35);
    const t = c.currentTime;
    [1318.5, 1760, 2637].forEach((f, i) => tone(c, out, f, t + i * 0.09, 1.6, 0.12));
  },
  /** Heartbeat, then a distant howl. */
  nightfall() {
    const c = ac();
    if (!c) return;
    const out = master(c, 0.6);
    const t = c.currentTime;
    for (const b of [0, 0.22, 0.9, 1.12]) tone(c, out, 52, t + b, 0.28, 0.8);
    const o = c.createOscillator();
    const lfo = c.createOscillator();
    const lfoGain = c.createGain();
    const g = c.createGain();
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1400;
    o.type = 'triangle';
    const h = t + 1.6;
    o.frequency.setValueAtTime(330, h);
    o.frequency.exponentialRampToValueAtTime(560, h + 0.7);
    o.frequency.exponentialRampToValueAtTime(470, h + 2.2);
    lfo.frequency.value = 5.5;
    lfoGain.gain.value = 9;
    lfo.connect(lfoGain).connect(o.frequency);
    g.gain.setValueAtTime(0.0001, h);
    g.gain.exponentialRampToValueAtTime(0.18, h + 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, h + 2.4);
    o.connect(f).connect(g).connect(out);
    o.start(h);
    lfo.start(h);
    o.stop(h + 2.5);
    lfo.stop(h + 2.5);
  },
  /** A village bell, struck twice. */
  daybreak() {
    const c = ac();
    if (!c) return;
    const out = master(c, 0.4);
    const t = c.currentTime;
    for (const strike of [0, 1.1]) {
      [1, 2.76, 5.4, 8.93].forEach((m, i) => tone(c, out, 392 * m, t + strike, 2.6 - i * 0.4, 0.22 / (i + 1)));
    }
  },
  /** Low drum for an elimination. */
  doom() {
    const c = ac();
    if (!c) return;
    const out = master(c, 0.7);
    const t = c.currentTime;
    tone(c, out, 70, t, 1.4, 0.9);
    tone(c, out, 105, t, 0.9, 0.3, 'triangle');
  },
  tap() {
    const c = ac();
    if (!c) return;
    tone(c, master(c, 0.25), 880, c.currentTime, 0.12, 0.2);
  },
};

/** Must be called from a user gesture to unlock audio on iOS. */
export function unlockAudio() {
  ac();
}
