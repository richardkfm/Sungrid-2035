// All sounds are made on the spot from noise and tones; there are no sound files.
import type { AlertKind, GameEvent } from '../sim/world.ts';
import { ALERT_TONE } from './words.ts';

export class Sound {
  private context: AudioContext | undefined;
  private out: GainNode | undefined;
  private noise: AudioBuffer | undefined;
  private readonly last: Record<string, number> = {};
  volume: number;

  constructor(volume: number) {
    this.volume = volume;
  }

  /** Browsers allow sound only after a click or key press. */
  wake(): void {
    if (this.context) return void this.context.resume();
    const context = new AudioContext();
    const squeeze = context.createDynamicsCompressor();
    this.out = context.createGain();
    this.out.gain.value = this.volume;
    this.out.connect(squeeze).connect(context.destination);
    this.noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    this.context = context;
  }

  setVolume(volume: number): void {
    this.volume = volume;
    if (this.out && this.context) this.out.gain.setTargetAtTime(volume, this.context.currentTime, 0.05);
  }

  event(e: GameEvent, near: number): void {
    if (e.kind === 'alert') return this.alert(e.alert);
    if (near <= 0.03) return;
    if (e.kind === 'boom') {
      const big = e.what === 'building';
      if (this.wait('boom', big ? 0.1 : 0.05)) this.burst(big ? 260 : 420, big ? 1.5 : 0.6, (big ? 0.9 : 0.5) * near, 40);
      return;
    }
    if (!this.wait(e.weapon, 0.045)) return;
    if (e.weapon === 'rifle') this.burst(2600, 0.06, 0.1 * near, 900);
    else if (e.weapon === 'cannon') this.burst(1300, 0.11, 0.2 * near, 260);
    else if (e.weapon === 'shell') this.burst(700, 0.4, 0.42 * near, 70);
    else if (e.weapon === 'missile') this.burst(1700, 0.55, 0.2 * near, 500);
    else if (e.weapon === 'ram') this.burst(900, 0.25, 0.22 * near, 120);
    else if (e.weapon === 'pulse') this.tone(240, 520, 0.16, 0.05 * near, 'triangle');
    else if (e.weapon === 'rail') {
      this.tone(2600, 70, 0.3, 0.12 * near, 'sawtooth');
      this.burst(1500, 0.5, 0.34 * near, 60);
    } else this.tone(1500, 380, 0.2, 0.09 * near, 'sawtooth');
  }

  click(): void {
    this.tone(900, 700, 0.035, 0.05, 'square');
  }

  order(): void {
    if (this.wait('order', 0.06)) this.tone(520, 640, 0.06, 0.07, 'triangle');
  }

  refuse(): void {
    this.tone(190, 150, 0.14, 0.12, 'square');
  }

  finish(won: boolean): void {
    (won ? [392, 494, 587, 784] : [392, 330, 294, 220]).forEach((f, i) => this.tone(f, f, 0.5, 0.14, 'triangle', i * 0.2));
  }

  private alert(kind: AlertKind): void {
    if (kind === 'unitReady' || kind === 'buildingDone') {
      if (this.wait('ready', 0.4)) [660, 880].forEach((f, i) => this.tone(f, f, 0.12, 0.07, 'sine', i * 0.08));
      return;
    }
    if (!this.wait('alert', 1.2)) return;
    if (ALERT_TONE[kind] === 'bad') [520, 400, 520].forEach((f, i) => this.tone(f, f, 0.13, 0.1, 'triangle', i * 0.14));
    else [440, 554].forEach((f, i) => this.tone(f, f, 0.2, 0.08, 'sine', i * 0.13));
  }

  private wait(name: string, seconds: number): boolean {
    if (!this.context) return false;
    const now = this.context.currentTime;
    if (now - (this.last[name] ?? -9) < seconds) return false;
    this.last[name] = now;
    return true;
  }

  private burst(cutoff: number, seconds: number, loud: number, end: number): void {
    const { context, out, noise } = this;
    if (!context || !out || !noise) return;
    const at = context.currentTime;
    const source = context.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, at);
    filter.frequency.exponentialRampToValueAtTime(end, at + seconds);
    this.fade(source.connect(filter), out, at, seconds, loud);
    source.start(at, Math.random() * 0.8);
    source.stop(at + seconds);
  }

  private tone(from: number, to: number, seconds: number, loud: number, type: OscillatorType, delay = 0): void {
    const { context, out } = this;
    if (!context || !out) return;
    const at = context.currentTime + delay;
    const source = context.createOscillator();
    source.type = type;
    source.frequency.setValueAtTime(from, at);
    source.frequency.exponentialRampToValueAtTime(to, at + seconds);
    this.fade(source, out, at, seconds, loud);
    source.start(at);
    source.stop(at + seconds);
  }

  private fade(from: AudioNode, to: AudioNode, at: number, seconds: number, loud: number): void {
    const gain = this.context!.createGain();
    gain.gain.setValueAtTime(loud, at);
    gain.gain.exponentialRampToValueAtTime(0.0008, at + seconds);
    from.connect(gain).connect(to);
  }
}
