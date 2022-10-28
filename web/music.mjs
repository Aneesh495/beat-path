import { HZ } from '../src/rules.mjs';

const patterns = {
  relay: { root: 43, bass: [0, 0, 7, 0, 3, 3, 10, 7], lead: [12, 15, 19, 22, 19, 15, 10, 7] },
  tunnel: { root: 39, bass: [0, 7, 2, 9, 0, 5, 3, 2], lead: [14, 19, 21, 24, 19, 17, 22, 14] },
  glass: { root: 48, bass: [0, 4, 9, 7, 2, 4, 11, 7], lead: [16, 19, 21, 23, 26, 23, 16, 14] }
};

function note(context, target, frequency, at, length, amount, type, end = frequency) {
  const oscillator = context.createOscillator();
  const shape = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, at);
  oscillator.frequency.exponentialRampToValueAtTime(end, at + length * .6);
  shape.gain.setValueAtTime(.0001, at);
  shape.gain.exponentialRampToValueAtTime(amount, at + .007);
  shape.gain.exponentialRampToValueAtTime(.0001, at + length);
  oscillator.connect(shape).connect(target);
  oscillator.start(at);
  oscillator.stop(at + length + .02);
  oscillator.onended = () => { oscillator.disconnect(); shape.disconnect(); };
}

function frequency(midi) {
  return 440 * 2 ** ((midi - 69) / 12);
}

export class BeatAudio {
  #context;
  #stem;
  #anchor;
  #step;
  #level;
  #active = false;
  enabled = false;
  offset = 0;

  async unlock() {
    if (!this.#context) this.#context = new AudioContext();
    await this.#context.resume();
  }

  start(level, tick) {
    this.stop();
    if (!this.enabled || !this.#context || this.#context.state !== 'running') return;
    this.#level = level;
    this.#stem = this.#context.createGain();
    this.#stem.gain.value = .26;
    this.#stem.connect(this.#context.destination);
    const position = tick / HZ;
    this.#anchor = this.#context.currentTime + .040 - position;
    this.#step = Math.ceil((position * level.bpm * 4) / 60);
    this.#active = true;
    this.schedule();
  }

  schedule() {
    if (!this.#active) return;
    const context = this.#context;
    const pattern = patterns[this.#level.song];
    const seconds = 60 / this.#level.bpm / 4;
    while (this.#anchor + this.#step * seconds + this.offset <= context.currentTime + .12) {
      const step = this.#step++;
      const at = this.#anchor + step * seconds + this.offset;
      if (at < context.currentTime - .02) continue;
      const start = Math.max(at, context.currentTime);
      if (step % 4 === 0) {
        note(context, this.#stem, 140, start, .15, .55, 'sine', 46);
        note(context, this.#stem, frequency(pattern.root + pattern.bass[Math.floor(step / 4) % 8]), start, .20, .26, 'triangle');
      }
      if ([2, 6, 13].includes(step % 16)) note(context, this.#stem, 920, start, .036, .07, 'triangle', 270);
      if ([1, 3, 7, 9, 11, 14].includes(step % 16)) {
        note(context, this.#stem, frequency(pattern.root + 12 + pattern.lead[step % 8]), start, .09, .085, 'sine');
      }
    }
  }

  stop() {
    this.#active = false;
    if (!this.#stem) return;
    const stem = this.#stem;
    const now = this.#context.currentTime;
    stem.gain.setTargetAtTime(.0001, now, .014);
    setTimeout(() => stem.disconnect(), 130);
    this.#stem = null;
  }
}
