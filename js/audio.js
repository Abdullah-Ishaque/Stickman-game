// =============================================================================
// audio.js — every sound is SYNTHESIZED with the Web Audio API (no sound files!).
//
// The building blocks:
//   - Oscillator: a pure tone (sine/square/saw/triangle) at some frequency
//   - Noise: random samples — sounds like "shhh", great for whooshes and booms
//   - Filter: removes high or low frequencies to shape the noise
//   - Gain: volume. We ramp gains up/down to make an "envelope" (attack + decay)
// =============================================================================

class AudioEngine {
  constructor() {
    this.ctx = null;           // created on the first click (browsers require a user gesture)
    this.master = null;
    this.volume = 0.6;
    this.listener = { x: 0, z: 0 }; // where the camera is, for distance fade
  }

  // Must be called from a click/keypress handler the first time.
  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    // A compressor keeps many sounds at once from distorting
    const comp = this.ctx.createDynamicsCompressor();
    this.master.connect(comp);
    comp.connect(this.ctx.destination);

    // 1 second of white noise we can reuse for every noisy sound
    const len = this.ctx.sampleRate;
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  // ---------------------------------------------------------------- helpers
  // Gain node with a quick attack and exponential decay ("pluck" envelope).
  env(peak, attack, decay, when = 0) {
    const t = this.ctx.currentTime + when;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    return g;
  }

  tone(type, freq, freqEnd, peak, attack, decay, out, when = 0) {
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + attack + decay);
    const g = this.env(peak, attack, decay, when);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + attack + decay + 0.05);
  }

  noise(filterType, freq, freqEnd, q, peak, attack, decay, out, when = 0) {
    const t = this.ctx.currentTime + when;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.setValueAtTime(freq, t);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + attack + decay);
    f.Q.value = q;
    const g = this.env(peak, attack, decay, when);
    src.connect(f).connect(g).connect(out);
    src.start(t);
    src.stop(t + attack + decay + 0.05);
  }

  // ---------------------------------------------------------------- public API
  // play('hit', {x, z}) — sounds far from the camera are quieter.
  play(name, pos) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    let vol = 1;
    if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.z)) {
      const d = Math.hypot(pos.x - this.listener.x, pos.z - this.listener.z);
      vol = Math.max(0.15, 1 - d / 35);
    }
    const out = this.ctx.createGain();
    out.gain.value = vol;
    out.connect(this.master);
    const fn = SOUNDS[name];
    if (fn) fn(this, out);
  }
}

// Each sound is a tiny recipe of tones + noise.
const SOUNDS = {
  swing: (a, o) => a.noise('bandpass', 600, 3000, 1.5, 0.35, 0.03, 0.16, o),
  heavySwing: (a, o) => a.noise('bandpass', 300, 1500, 1.2, 0.5, 0.06, 0.3, o),
  hit: (a, o) => {
    a.tone('sine', 160, 50, 0.8, 0.005, 0.18, o);
    a.noise('lowpass', 2500, 400, 0.8, 0.5, 0.005, 0.12, o);
  },
  clash: (a, o) => { // metal on metal: several inharmonic high tones
    for (const f of [1250, 1870, 2630, 3520]) a.tone('triangle', f, f * 0.98, 0.12, 0.002, 0.35, o);
    a.noise('highpass', 3000, 0, 0.7, 0.4, 0.002, 0.08, o);
  },
  parry: (a, o) => { // bright bell "ring"
    for (const [f, v] of [[1400, 0.25], [2100, 0.18], [3300, 0.12], [4650, 0.08]]) a.tone('sine', f, 0, v, 0.002, 1.1, o);
    a.noise('highpass', 4000, 0, 0.7, 0.4, 0.002, 0.06, o);
  },
  guardBreak: (a, o) => {
    a.tone('sawtooth', 400, 80, 0.4, 0.005, 0.4, o);
    a.noise('bandpass', 1500, 300, 1, 0.5, 0.005, 0.3, o);
  },
  fireball: (a, o) => {
    a.noise('lowpass', 400, 2200, 0.8, 0.6, 0.05, 0.4, o);
    a.tone('sine', 120, 60, 0.4, 0.02, 0.35, o);
  },
  explode: (a, o) => {
    a.noise('lowpass', 1800, 100, 0.7, 0.9, 0.005, 0.6, o);
    a.tone('sine', 90, 35, 0.7, 0.005, 0.4, o);
  },
  ice: (a, o) => { // crystal pings
    for (let i = 0; i < 6; i++) a.tone('sine', 2000 + Math.random() * 3000, 0, 0.12, 0.002, 0.25, o, i * 0.04);
    a.noise('highpass', 6000, 0, 0.5, 0.2, 0.05, 0.4, o);
  },
  freeze: (a, o) => {
    a.noise('highpass', 3000, 8000, 0.8, 0.5, 0.01, 0.5, o);
    for (let i = 0; i < 4; i++) a.tone('square', 900 + i * 450, 0, 0.05, 0.002, 0.2, o, i * 0.03);
  },
  iceThrow: (a, o) => { // crystal whoosh
    a.noise('bandpass', 2500, 6000, 3, 0.35, 0.01, 0.18, o);
    a.tone('sine', 2600 + Math.random() * 800, 1800, 0.08, 0.002, 0.15, o);
  },
  shatter: (a, o) => { // glass-like burst of tiny pings
    a.noise('highpass', 5000, 0, 0.6, 0.45, 0.002, 0.15, o);
    for (let i = 0; i < 5; i++) a.tone('triangle', 3000 + Math.random() * 4000, 0, 0.06, 0.001, 0.12, o, i * 0.015);
  },
  zapThrow: (a, o) => { // electric crackle + rising buzz
    a.tone('sawtooth', 120, 900, 0.25, 0.01, 0.2, o);
    for (let i = 0; i < 6; i++) a.noise('highpass', 3000, 0, 0.5, 0.35, 0.001, 0.02, o, i * 0.03);
  },
  zap: (a, o) => {
    a.tone('square', 90, 60, 0.3, 0.002, 0.25, o);
    for (let i = 0; i < 8; i++) a.noise('highpass', 2500, 0, 0.5, 0.4, 0.001, 0.025, o, i * 0.025);
  },
  rumble: (a, o) => { a.noise('lowpass', 300, 60, 0.8, 0.9, 0.01, 0.6, o); a.tone('sine', 55, 35, 0.6, 0.01, 0.5, o); },
  shadowOut: (a, o) => { a.noise('bandpass', 1200, 200, 2, 0.4, 0.01, 0.3, o); a.tone('sine', 300, 80, 0.2, 0.01, 0.3, o); },
  shadowIn: (a, o) => { a.noise('bandpass', 200, 1500, 2, 0.4, 0.02, 0.2, o); a.tone('sine', 80, 400, 0.2, 0.01, 0.2, o); },
  chime: (a, o) => [880, 1109, 1319, 1760].forEach((f, i) => a.tone('sine', f, 0, 0.15, 0.01, 0.8, o, i * 0.08)),
  warp: (a, o) => { a.tone('sawtooth', 400, 60, 0.2, 0.05, 0.6, o); a.noise('lowpass', 800, 100, 3, 0.3, 0.05, 0.6, o); },
  shield: (a, o) => { a.tone('sine', 520, 780, 0.2, 0.02, 0.4, o); a.tone('triangle', 1040, 1560, 0.08, 0.02, 0.4, o); },
  charge: (a, o) => a.tone('sawtooth', 200, 900, 0.15, 0.3, 0.3, o),
  thunder: (a, o) => {
    a.noise('highpass', 2000, 0, 0.5, 1.0, 0.002, 0.12, o);      // crack
    a.noise('lowpass', 900, 60, 0.6, 1.0, 0.01, 1.6, o);          // rumble
    a.tone('sine', 70, 30, 0.6, 0.01, 1.0, o);
  },
  wind: (a, o) => {
    a.noise('bandpass', 300, 1800, 2, 0.7, 0.08, 0.5, o);
    a.noise('bandpass', 900, 400, 3, 0.4, 0.05, 0.6, o);
  },
  dodge: (a, o) => a.noise('lowpass', 900, 300, 1, 0.3, 0.02, 0.2, o),
  death: (a, o) => { a.tone('sawtooth', 300, 40, 0.4, 0.01, 0.9, o); a.noise('lowpass', 600, 80, 1, 0.4, 0.01, 0.8, o); },
  beep: (a, o) => a.tone('square', 660, 0, 0.15, 0.005, 0.15, o),
  go: (a, o) => { a.tone('square', 990, 0, 0.18, 0.005, 0.4, o); a.tone('square', 1320, 0, 0.1, 0.005, 0.4, o); },
  click: (a, o) => a.tone('triangle', 800, 600, 0.12, 0.002, 0.06, o),
  victory: (a, o) => [523, 659, 784, 1046].forEach((f, i) => a.tone('triangle', f, 0, 0.25, 0.01, 0.5, o, i * 0.15)),
  defeat: (a, o) => [392, 330, 262, 196].forEach((f, i) => a.tone('triangle', f, 0, 0.25, 0.01, 0.6, o, i * 0.2)),
};

// One shared audio engine for the whole game.
export const audio = new AudioEngine();
