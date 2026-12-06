// Tiny synthesised sound effects (no audio files needed).
export class Effects {
  constructor() {
    this.ctx = null;
    this.volume = 1;
  }

  unlock() {
    this.ctx ||= new AudioContext();
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  tone(from, to, duration, type = 'square', volume = 0.08, delay = 0) {
    if (!this.ctx || this.volume <= 0) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + duration);
    gain.gain.setValueAtTime(volume * this.volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + duration);
  }

  // Short filtered noise burst, used for footsteps, hand grabs and explosions.
  noise(duration, cutoff, volume) {
    if (!this.ctx || this.volume <= 0) return;
    const length = Math.ceil(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2;
    const source = this.ctx.createBufferSource();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    source.buffer = buffer;
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    gain.gain.value = volume * this.volume;
    source.connect(filter).connect(gain).connect(this.ctx.destination);
    source.start();
  }

  step() { this.noise(0.07, 700 + Math.random() * 200, 0.12); }
  climb() { this.noise(0.05, 1800, 0.1); this.tone(300 + Math.random() * 60, 220, 0.04, 'triangle', 0.03); }
  boom() { this.noise(0.7, 500, 0.8); this.tone(110, 30, 0.5, 'sawtooth', 0.12); }
  oof() { this.tone(330, 110, 0.22, 'sawtooth', 0.14); this.tone(210, 80, 0.2, 'square', 0.06, 0.03); }
  jump() { this.tone(220, 440, 0.12, 'sine', 0.07); }
  boost() { this.tone(200, 900, 0.25, 'sine', 0.1); }
  shoot() { this.tone(700, 180, 0.12, 'triangle', 0.1); }
  hit() { this.tone(160, 60, 0.15, 'square', 0.12); }
  click() { this.tone(900, 700, 0.05, 'square', 0.04); }
  checkpoint() { [660, 880].forEach((f, i) => this.tone(f, f, 0.12, 'triangle', 0.09, i * 0.1)); }
  win() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, f, 0.18, 'triangle', 0.09, i * 0.12)); }
}
