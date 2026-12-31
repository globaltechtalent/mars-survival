// natural-sounds.js — natural sounds ONLY, no music (user rule).
//
// Every effect is filtered noise from one shared buffer: Mars wind, steps
// in dust, thuds, hisses, clinks, breathing, engine rumble, explosions.
// There are no oscillators, no melodies, no beeps and no music anywhere in
// this module. The AudioContext is created lazily on first user gesture.

const SOUNDS = {
  step:   { dur: 0.07, vol: 0.04, freq: 220, type: 'lowpass' },
  jump:   { dur: 0.22, vol: 0.06, freq: 420, type: 'bandpass', freqEnd: 980 },
  land:   { dur: 0.14, vol: 0.10, freq: 130, type: 'lowpass' },
  zap:    { dur: 0.14, vol: 0.05, freq: 2400, type: 'highpass', freqEnd: 500 },
  hit:    { dur: 0.12, vol: 0.09, freq: 220, type: 'lowpass' },
  hurt:   { dur: 0.20, vol: 0.12, freq: 180, type: 'lowpass', freqEnd: 90 },
  pickup: { dur: 0.07, vol: 0.07, freq: 2100, type: 'bandpass' },
  craft:  { dur: 0.08, vol: 0.10, freq: 650, type: 'bandpass' },
  alien:  { dur: 0.65, vol: 0.11, freq: 320, type: 'lowpass', freqEnd: 85 },
  warning:{ dur: 0.18, vol: 0.06, freq: 2600, type: 'highpass' },
  breath: { dur: 0.50, vol: 0.045, freq: 650, type: 'bandpass', freqEnd: 420 },
  ui:     { dur: 0.045, vol: 0.05, freq: 1200, type: 'bandpass' },
  spray:  { dur: 0.80, vol: 0.15, freq: 2800, type: 'highpass' },
  boom:   { dur: 1.20, vol: 0.26, freq: 110, type: 'lowpass', freqEnd: 45 },
  engine: { dur: 2.40, vol: 0.20, freq: 150, type: 'lowpass', freqEnd: 70 },
  door:   { dur: 0.45, vol: 0.09, freq: 300, type: 'bandpass', freqEnd: 140 },
  splash: { dur: 0.30, vol: 0.08, freq: 900, type: 'bandpass', freqEnd: 400 },
};
export const SOUND_NAMES = Object.freeze(Object.keys(SOUNDS));

export function createNaturalSounds(opts = {}) {
  const ACClass = opts.AudioContextClass
    || (typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext));
  let enabled = opts.enabled !== false;
  let ctx = null;
  let master = null;
  let noiseBuf = null;
  let windGain = null;
  let windFilter = null;
  let windLevel = 0.22;

  function start() {
    if (!enabled || !ACClass) return false;
    try {
      if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
      ctx = new ACClass();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18; comp.ratio.value = 6;
      comp.connect(ctx.destination);
      master = ctx.createGain();
      master.gain.value = 0.9;
      master.connect(comp);

      const len = ctx.sampleRate * 2;
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      let brown = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        brown = (brown + 0.02 * w) / 1.02;
        d[i] = brown * 3.2 + w * 0.25;
      }
      // Looping Mars wind through a low-pass filter.
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf; src.loop = true;
      windFilter = ctx.createBiquadFilter();
      windFilter.type = 'lowpass'; windFilter.frequency.value = 300;
      windGain = ctx.createGain();
      windGain.gain.value = 0.04;
      src.connect(windFilter); windFilter.connect(windGain); windGain.connect(master);
      src.start();
      setWind(windLevel);
      return true;
    } catch (e) {
      ctx = null;
      return false;
    }
  }

  function noise(spec, delay = 0) {
    if (!enabled || !ctx || !noiseBuf) return false;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf; src.loop = true;
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const f = ctx.createBiquadFilter();
    f.type = spec.type; f.frequency.value = spec.freq; f.Q.value = 0.9;
    if (spec.freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(40, spec.freqEnd), t0 + spec.dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(spec.vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + spec.dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t0, Math.random() * 1.2);
    src.stop(t0 + spec.dur + 0.02);
    return true;
  }

  function play(name) {
    if (name === 'craft') { // three tool clinks, still pure noise
      const a = noise(SOUNDS.craft);
      noise({ ...SOUNDS.craft, freq: 520 }, 0.14);
      noise({ ...SOUNDS.craft, freq: 1500, vol: 0.07 }, 0.30);
      return a;
    }
    const spec = SOUNDS[name];
    return spec ? noise(spec) : false;
  }

  /** Wind strength 0..1 (dust storm raises it). */
  function setWind(level) {
    windLevel = Math.min(1, Math.max(0, Number.isFinite(level) ? level : 0));
    if (!ctx || !windGain) return;
    const base = 0.025 + windLevel * 0.085;
    windGain.gain.linearRampToValueAtTime(base, ctx.currentTime + 0.8);
    windFilter.frequency.linearRampToValueAtTime(260 + windLevel * 700, ctx.currentTime + 0.8);
  }

  function setEnabled(on) {
    enabled = !!on;
    if (enabled) start();
    else if (ctx && ctx.state === 'running') ctx.suspend();
    return enabled;
  }

  const api = { start, play, setWind, setEnabled, get enabled() { return enabled; } };
  // Convenience: sfx.step(), sfx.boom(), ... (laser/alarm kept as aliases
  // to noise effects so existing call sites stay music-free).
  for (const name of SOUND_NAMES) api[name] = () => play(name);
  api.laser = () => play('zap');
  api.alarm = () => play('warning');
  return api;
}
