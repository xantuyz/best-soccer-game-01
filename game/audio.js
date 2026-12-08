let ctx = null;
let muted = false;
let noiseBuffer = null;

function getContext() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const len = ctx.sampleRate;
    const data = noiseBuffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i += 1) {
      // Noise from a simple LCG.
      last = (last * 1664525 + 1013904223) >>> 0;
      data[i] = (last / 4294967296) * 2 - 1;
    }
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

export function unlockSynthesizedMatchAudio() {
  getContext();
}

export function setMatchAudioMuted(m) { muted = m; }

function tone(freq, dur, type, gain, when = 0) {
  if (muted) return;
  const ac = getContext();
  if (!ac) return;
  const t0 = ac.currentTime + when;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(g);
  g.connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise(dur, gain, filterFreq, when = 0) {
  if (muted) return;
  const ac = getContext();
  if (!ac || !noiseBuffer) return;
  const t0 = ac.currentTime + when;
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer;
  src.loop = true;
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = filterFreq;
  const g = ac.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  src.connect(filter);
  filter.connect(g);
  g.connect(ac.destination);
  src.start(t0);
  src.stop(t0 + dur + 0.02);
}

export function playKickSound(power) {
  tone(150 + power * 60, 0.09, 'sine', 0.25 + power * 0.2);
  noise(0.06, 0.12 + power * 0.1, 900);
}

export function playLoftSound() {
  noise(0.18, 0.1, 1600);
  tone(320, 0.12, 'triangle', 0.08);
}

export function playPostSound() {
  tone(620, 0.22, 'square', 0.12);
  tone(930, 0.18, 'square', 0.08, 0.02);
}

export function playWhistleSound(long) {
  tone(2350, long ? 0.5 : 0.22, 'square', 0.1);
  tone(2350, long ? 0.5 : 0.22, 'square', 0.1, long ? 0.55 : 0.26);
}

export function playGoalCrowdReaction() {
  noise(1.4, 0.22, 700);
  noise(1.1, 0.14, 1400, 0.1);
  tone(523, 0.3, 'triangle', 0.06);
  tone(659, 0.3, 'triangle', 0.06, 0.12);
}
