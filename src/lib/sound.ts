'use client';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx || (audioCtx.state as string) === 'closed') {
    audioCtx = new Ctx();
  }
  const state = audioCtx.state as string;
  if (state === 'suspended' || state === 'interrupted') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

/**
 * Synthesizes an ultra-subtle ceramic poker chip clack using Web Audio API.
 */
export function playChipClack(muted: boolean, doubleClack = false): void {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const triggerHit = (delay: number, baseFreq: number, gainPeak: number) => {
    const now = ctx.currentTime + delay;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.45, now + 0.045);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);

    // Subtle crisp click transient
    const clickOsc = ctx.createOscillator();
    const clickGain = ctx.createGain();
    clickOsc.type = 'sine';
    clickOsc.frequency.setValueAtTime(baseFreq * 2.1, now);
    clickOsc.frequency.exponentialRampToValueAtTime(baseFreq * 0.9, now + 0.02);

    clickGain.gain.setValueAtTime(0.0001, now);
    clickGain.gain.exponentialRampToValueAtTime(gainPeak * 0.45, now + 0.002);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);

    clickOsc.connect(clickGain);
    clickGain.connect(ctx.destination);
    clickOsc.start(now);
    clickOsc.stop(now + 0.03);
  };

  triggerHit(0, 1850, 0.075);
  if (doubleClack) {
    triggerHit(0.048, 2240, 0.06);
  }
}

export function playBigBetImpact(muted: boolean, isAllIn: boolean): void {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;

  // Warm low-end felt table thud
  const thudOsc = ctx.createOscillator();
  const thudGain = ctx.createGain();
  thudOsc.type = 'sine';
  thudOsc.frequency.setValueAtTime(isAllIn ? 115 : 95, now + 0.14);
  thudOsc.frequency.exponentialRampToValueAtTime(34, now + 0.34);

  thudGain.gain.setValueAtTime(0.0001, now + 0.14);
  thudGain.gain.exponentialRampToValueAtTime(isAllIn ? 0.14 : 0.1, now + 0.155);
  thudGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

  thudOsc.connect(thudGain);
  thudGain.connect(ctx.destination);
  thudOsc.start(now + 0.14);
  thudOsc.stop(now + 0.38);

  // Cascading ceramic chip-stack clacks
  const delays = isAllIn ? [0, 0.045, 0.09, 0.135, 0.18] : [0, 0.05, 0.1];
  delays.forEach((d, idx) => {
    const t = now + d;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1750 + idx * 190, t);
    osc.frequency.exponentialRampToValueAtTime(820, t + 0.045);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.07, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.06);
  });
}

export function playCheckTap(muted: boolean): void {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(240, now);
  osc.frequency.exponentialRampToValueAtTime(95, now + 0.06);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.07, now + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.08);
}

export function playPayoutChime(muted: boolean): void {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const notes = [880, 1174.66, 1479.98];
  notes.forEach((freq, i) => {
    const start = ctx.currentTime + i * 0.045;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.05, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.24);
  });
}
