// Everything the player hears. Effects, buildings and the music of a match are made on the spot from noise and tones.
// Only the voices and the piece on the start screen are recordings.
import { rules } from '../data/index.ts';
import type { FactionId, MapData, Order } from '../sim/types.ts';
import type { BuildingView, PlayerView, UnitView } from '../sim/view.ts';
import type { AlertKind, GameEvent } from '../sim/world.ts';
import { noiseLevel, SOUND_RATE } from './instruments.ts';
import { Pulse } from './mood.ts';
import { Music } from './music.ts';
import { Piece } from './piece.ts';
import { BUILDING_SITE, NO_POWER, PLACED, playLayers, SIGNATURES } from './signatures.ts';
import { Announcer, Picker, Recordings, Replies, type Line, type News, type Reply } from './voices.ts';
import { ALERT_TONE } from './words.ts';

/** How loud each part is, 0 to 1, as set by the player. */
export interface Volumes {
  volume: number;
  voices: number;
  music: number;
}

/** The music is planned this far ahead, so that a slow picture never makes it stumble. */
const AHEAD_SECONDS = 0.45;
const PLAN_EVERY_MS = 100;
/** If the recording of the start screen has not come by then, the live music plays there too. */
const PATIENCE_SECONDS = 4;
/** Evens out the recordings and the music, so that with the usual settings a voice stands just above the music. */
const LOUD = { units: 0.7, news: 0.82, music: 1.4 };
/** What is left of the music while somebody speaks. */
const BEHIND_VOICES = 0.6;

interface Buses {
  effects: GainNode;
  units: GainNode;
  news: GainNode;
  music: GainNode;
  /** Makes room for voices, apart from the volumes the player has set. */
  behind: GainNode;
  aside: GainNode;
}

export class Sound {
  private context: AudioContext | undefined;
  private out: GainNode | undefined;
  private buses: Buses | undefined;
  private noise: AudioBuffer | undefined;
  private music: Music | undefined;
  /** The live music gives way to the recording through this. */
  private live: GainNode | undefined;
  private piece: Piece | undefined;
  /** No match is running, so the recording plays. */
  private atStart = true;
  private readonly last: Record<string, number> = {};
  private volumes: Volumes;
  private readonly recordings = new Recordings('./game/voices/');
  private readonly replies = new Replies();
  private readonly announcer = new Announcer();
  private readonly picker = new Picker();
  private readonly pulse = new Pulse();
  private faction: FactionId = 'consortium';
  /** What comes out of the ground on this map, for the names of buildings. */
  private fuel: MapData['fuel'] = 'oil';
  private speaking: AudioBufferSourceNode | undefined;
  private signature: GainNode | undefined;
  private hidden = false;
  /** The last lines that were played, newest first. For the browser tests. */
  readonly heard: string[] = [];

  constructor(volumes: Volumes) {
    this.volumes = { ...volumes };
  }

  /** Browsers allow sound only after a click or key press. */
  wake(): void {
    if (this.context) {
      if (this.context.state !== 'running') void this.context.resume();
      this.playPiece();
      return;
    }
    // A little more room between working a sound out and hearing it than usual, so that a busy phone does not stumble.
    const context = new AudioContext({ sampleRate: SOUND_RATE, latencyHint: 'balanced' });
    const squeeze = context.createDynamicsCompressor();
    squeeze.connect(context.destination);
    const bus = (into: AudioNode) => {
      const gain = context.createGain();
      gain.connect(into);
      return gain;
    };
    const behind = bus(squeeze);
    const aside = bus(squeeze);
    this.buses = { effects: bus(squeeze), units: bus(aside), news: bus(squeeze), music: bus(behind), behind, aside };
    this.out = this.buses.effects;
    this.noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * noiseLevel(SOUND_RATE);
    this.context = context;
    this.setVolumes(this.volumes);
    this.live = bus(this.buses.music);
    this.piece = new Piece(context, this.buses.music, './game/music/signal-from-the-ground.mp3');
    this.playPiece();
    setInterval(() => this.plan(), PLAN_EVERY_MS);
  }

  setVolumes({ volume, voices, music }: Volumes): void {
    this.volumes = { volume, voices, music };
    const { buses, context } = this;
    if (!buses || !context) return;
    const set = (bus: GainNode, value: number) => bus.gain.setTargetAtTime(value, context.currentTime, 0.05);
    set(buses.effects, volume);
    set(buses.units, voices * LOUD.units);
    set(buses.news, voices * LOUD.news);
    // Squared, because the lower half of the slider would otherwise hardly differ. Nobody wants to hear it from another tab.
    set(buses.music, this.hidden ? 0 : music ** 2 * LOUD.music);
    this.playPiece();
  }

  /** The page went into the background or came back. */
  hide(hidden: boolean): void {
    this.hidden = hidden;
    this.setVolumes(this.volumes);
  }

  /** A match begins, or with `undefined` the start screen. */
  begin(faction: FactionId | undefined, fuel: MapData['fuel'] = 'oil'): void {
    this.fuel = fuel;
    this.replies.reset();
    this.announcer.reset();
    this.pulse.reset();
    this.calm(true);
    this.atStart = !faction;
    this.playPiece();
    if (!faction) return;
    this.music?.restart();
    this.faction = faction;
    void this.recordings.load(faction);
    this.tell('start');
  }

  /** The recording plays on the start screen and nowhere else. Nobody has to load it who has turned the music off. */
  private playPiece(): void {
    if (this.atStart && this.volumes.music > 0 && !this.hidden) this.piece?.play();
    else this.piece?.stop(!this.atStart);
  }

  /** What plays right now. For the browser tests. */
  get playing(): 'recording' | 'live' | undefined {
    if (this.atStart && this.piece?.running) return 'recording';
    return this.music ? 'live' : undefined;
  }

  /** Takes the drums out of the music, as in the pause menu. */
  calm(calm: boolean): void {
    this.pulse.mood.calm = calm;
  }

  follow(view: PlayerView): void {
    this.pulse.follow(view);
  }

  /** The player has selected something. */
  selected(units: UnitView[], building: BuildingView | undefined): void {
    const { context, noise, buses } = this;
    if (!context || !buses || !noise) return;
    const speaker = spokesman(units);
    if (speaker) return this.answer(speaker, this.replies.select(speaker, seconds()));
    if (!building) return;
    const layers = !building.done ? BUILDING_SITE : !building.lit || !building.running ? NO_POWER : SIGNATURES[building.type];
    if (!layers || !this.wait('building', 0.12)) return;
    // The next building cuts off the one before.
    this.signature?.gain.setTargetAtTime(0, context.currentTime, 0.02);
    const mine = context.createGain();
    mine.gain.value = 1.7;
    mine.connect(buses.effects);
    this.signature = mine;
    setTimeout(() => mine.disconnect(), (playLayers(context, mine, noise, layers) + 0.2) * 1000);
  }

  /** The player has given units an order. */
  ordered(order: Order, units: UnitView[]): void {
    const kind = order.kind === 'attack' || (order.kind === 'move' && order.attack) ? 'attack' : order.kind === 'move' ? 'move' : order.kind === 'harvest' || order.kind === 'mend' ? 'work' : undefined;
    if (!kind || !('units' in order)) return;
    const asked = units.filter((u) => order.units.includes(u.id));
    // Haulers in an attack-move have nothing to say about attacking.
    const able = asked.filter((u) => this.recordings.find(this.faction, u.type, kind));
    const speaker = spokesman(able.length > 0 ? able : asked);
    if (speaker) this.answer(speaker, this.replies.order(able.length > 0 ? kind : 'move', seconds()));
  }

  event(e: GameEvent, near: number): void {
    if (e.kind === 'alert') return this.alert(e.alert, e.type);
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

  /** A building has found its place. */
  placed(): void {
    if (this.context && this.out && this.noise) playLayers(this.context, this.out, this.noise, PLACED);
  }

  click(): void {
    this.tone(900, 700, 0.035, 0.05, 'square');
  }

  order(): void {
    if (this.wait('order', 0.06)) this.tone(520, 640, 0.06, 0.07, 'triangle');
  }

  refuse(why: string): void {
    this.tone(190, 150, 0.14, 0.12, 'square');
    if (why === 'Not enough Credits') this.tell('credits');
  }

  /** In the key of the music. */
  finish(won: boolean): void {
    (won ? [400, 500, 600, 800] : [400, 337, 300, 225]).forEach((f, i) => this.tone(f, f, 0.5, 0.14, 'triangle', i * 0.2));
  }

  /** The match has a winner. */
  result(won: boolean): void {
    this.calm(true);
    this.finish(won);
    this.announcer.reset();
    this.tell(won ? 'won' : 'lost');
  }

  private tell(news: News, type?: string): void {
    this.announcer.tell(news, seconds(), type);
  }

  /** Ten times a second: plans the music and lets the announcer speak. */
  private plan(): void {
    const { context, buses, volumes } = this;
    if (!context || !buses || context.state !== 'running') return;
    const live = !this.atStart || this.piece!.missing > PATIENCE_SECONDS;
    this.live!.gain.setTargetAtTime(live ? 1 : 0, context.currentTime, live ? 0.3 : 0.8);
    if (live && volumes.music > 0 && !this.hidden) {
      this.music ??= new Music(context, this.live!);
      Object.assign(this.music.mood, this.pulse.mood);
      this.music.fill(context.currentTime + AHEAD_SECONDS);
    }
    const now = seconds();
    if (!this.recordings.ready(this.faction)) return;
    const next = this.announcer.next(now);
    if (!next) return;
    const line = `${next.news}.${next.type}`;
    const lines = (this.fuel === 'gas' && this.recordings.find('announcer', 'announcer', `${line}OnGas`)) || (next.type && this.recordings.find('announcer', 'announcer', line)) || this.recordings.find('announcer', 'announcer', next.news);
    if (!lines) return;
    const { long } = this.speak(lines, `announcer ${next.news}`, buses.news);
    this.announcer.talking(now, long);
    this.makeRoom(buses.aside, 0.45, long);
  }

  private answer(type: string, reply: Reply | undefined): void {
    const lines = reply && this.recordings.find(this.faction, type, reply);
    if (!lines || !this.buses || !this.context) return;
    // A new answer cuts off the last one.
    this.speaking?.stop();
    this.speaking = this.speak(lines, `${type} ${reply}`, this.buses.units).source;
  }

  private speak({ sound, lines }: { sound: AudioBuffer; lines: Line[] }, name: string, bus: GainNode): { source: AudioBufferSourceNode; long: number } {
    const [start, length] = this.picker.pick(`${bus === this.buses!.news} ${name}`, lines);
    const source = this.context!.createBufferSource();
    source.buffer = sound;
    source.connect(bus);
    // Not every browser unpacks to the very same moment, and there is silence between the lines.
    source.start(0, Math.max(0, start / 1000 - 0.03), length / 1000 + 0.07);
    this.heard.unshift(name);
    this.heard.length = Math.min(this.heard.length, 20);
    if (this.volumes.voices > 0) this.makeRoom(this.buses!.behind, BEHIND_VOICES, length / 1000);
    return { source, long: length / 1000 };
  }

  private makeRoom(bus: GainNode, share: number, seconds: number): void {
    const now = this.context!.currentTime;
    bus.gain.cancelScheduledValues(now);
    bus.gain.setTargetAtTime(share, now, 0.05);
    bus.gain.setTargetAtTime(1, now + seconds, 0.25);
  }

  private alert(kind: AlertKind, type: string | undefined): void {
    if (kind !== 'unitReady') this.tell(kind, type);
    else if (type) this.answer(type, this.replies.ready(seconds()));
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

const seconds = (): number => performance.now() / 1000;

/** Whoever cost the most speaks for a group. */
function spokesman(units: UnitView[]): string | undefined {
  return units.reduce<string | undefined>((best, { type }) => (best && rules.units[best]!.credits >= rules.units[type]!.credits ? best : type), undefined);
}
