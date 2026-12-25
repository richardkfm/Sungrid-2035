// The screens around an online match: open or join a game, wait for the other player, get ready.
import { NAME_LENGTH } from '../net/wire.ts';
import { readCode, type Room, type Seat } from '../net/room.ts';
import { choices, rules } from '../data/index.ts';
import type { MatchOptions } from '../data/options.ts';
import type { FactionId } from '../sim/types.ts';
import { el, setText } from './dom.ts';
import type { Menu } from './menu.ts';

const ADDRESS = 'Your browsers connect directly, so the other player can see your internet address. Play with people you know.';

export class Lobby {
  onOpen: ((name: string) => void) | undefined;
  onJoin: ((name: string, code: string) => void) | undefined;
  onReady: ((ready: boolean) => void) | undefined;
  onFaction: ((faction: FactionId) => void) | undefined;
  /** Only the host can change them. */
  onOptions: ((options: MatchOptions) => void) | undefined;
  onLeave: (() => void) | undefined;
  private readonly menu: Menu;
  private readonly inviteFor: (code: string) => string;
  /** What the room looked like when it was last drawn, so the ping does not rebuild buttons under the pointer. */
  private key = '';
  private readonly ping = el('span');

  constructor(menu: Menu, inviteFor: (code: string) => string) {
    this.menu = menu;
    this.inviteFor = inviteFor;
  }

  /** `invited`: the code from an invite link. */
  showEntrance(invited?: string): void {
    const { menu } = this;
    const name = el('input', { type: 'text', id: 'name', maxlength: String(NAME_LENGTH), autocomplete: 'nickname', placeholder: 'Player' });
    name.value = menu.settings.name;
    const keepName = () => {
      menu.settings.name = name.value.trim();
      menu.save();
      return name.value;
    };
    const nameField = el('label.field', { for: 'name' }, 'Your name', name);
    const back = menu.button('Back', () => this.onLeave?.());
    if (invited) {
      const join = () => this.onJoin?.(keepName(), invited);
      onEnter(name, join);
      menu.show('online', el('h1', {}, 'You are invited'), el('p.lead', {}, 'One against one, in Italy.'), nameField, el('p.facts-note', {}, ADDRESS), el('div.row', {}, menu.button('Join game', join, 'primary'), back));
      return name.focus();
    }
    const code = el('input', { type: 'text', id: 'code', autocomplete: 'off', spellcheck: 'false' });
    const problem = el('p.note', { role: 'alert' });
    const join = () => {
      const read = readCode(code.value);
      if (read) this.onJoin?.(keepName(), read);
      else setText(problem, 'A code has six letters or digits. You can also paste the whole link.');
    };
    onEnter(code, join);
    menu.show('online',
      el('h1', {}, 'Play online'),
      el('p.lead', {}, 'One against one. Open a game and send the link to a friend.'),
      nameField,
      menu.button('Open a game', () => this.onOpen?.(keepName()), 'primary'),
      el('div.field', {}, el('label', { for: 'code' }, 'Or join with a code or link'), el('div.beside', {}, code, menu.button('Join', join))),
      problem,
      el('p.facts-note', {}, ADDRESS),
      back);
  }

  /** Draws the room as it is now. */
  showRoom(room: Room, force = false): void {
    const { menu } = this;
    setText(this.ping, room.roundTrip === undefined ? '' : `Response time ${room.roundTrip} ms.`);
    const { state, me, them, note, problem, code, connected, options } = room;
    const key = JSON.stringify([state, me, them, note, problem, code, connected, room.host ? 0 : options]);
    if (key === this.key && !force) return;
    this.key = key;
    const leave = menu.button(state === 'closed' ? 'Back' : 'Leave', () => this.onLeave?.());
    if (state === 'closed') return menu.show('online', el('h1', {}, 'No game'), el('p.lead', {}, problem ?? 'The game was closed.'), leave);
    if (state === 'connecting') return menu.show('online', el('h1', {}, room.host ? 'Opening the game' : 'Joining'), el('p.lead', { role: 'status' }, 'This takes a few seconds.'), leave);
    const seat = ({ name, ready, faction }: Seat, own: boolean) => el('li', { class: ready ? 'ready' : '' }, own ? `${name} (you)` : name, el('span', {}, rules.factions[faction].name, !them ? '' : ready ? ', ready' : ', not ready'));
    const children: Node[] = [el('h1', {}, them ? 'Get ready' : 'Invite a friend')];
    if (note) children.push(el('p.note', { role: 'status' }, note));
    if (them && !connected) children.push(el('p.note', { role: 'status' }, `The connection to ${them.name} broke. Trying again.`));
    if (!them) children.push(...this.invite(code));
    children.push(el('ul.seats', {}, seat(me, true), them ? seat(them, false) : el('li.empty', {}, 'Waiting for the other player')));
    children.push(menu.factionChoice(me.faction, (faction) => this.onFaction?.(faction)));
    if (room.host) children.push(menu.optionChoice(options, (next) => this.onOptions?.(next)));
    else if (them) children.push(el('p.agreed', { role: 'status' }, `${them.name} chose: ${describe(options)}.`));
    if (them) children.push(el('p.facts-note', {}, me.ready ? `The match starts when ${them.name} is ready.` : 'The match starts when both are ready. Chance decides who starts where.', ' ', this.ping));
    const ready = menu.button(me.ready ? 'Not ready' : 'Ready', () => this.onReady?.(!me.ready), me.ready ? '' : 'primary');
    menu.show('online', ...children, el('div.row', {}, ...(them ? [ready] : []), leave));
  }

  private invite(code: string): Node[] {
    const link = el('input', { type: 'text', readonly: '', 'aria-label': 'Invite link' });
    link.value = this.inviteFor(code);
    link.onclick = () => link.select();
    const copy = this.menu.button('Copy link', () => {
      const done = () => setText(copy, 'Copied');
      link.select();
      // Without permission for the clipboard the link stays selected, ready for the keyboard.
      navigator.clipboard?.writeText(link.value).then(done, () => setText(copy, 'Press Ctrl+C'));
    }, 'primary');
    return [el('p.lead', {}, 'Send this link. Leave this page open until your friend is here.'), el('div.beside', {}, link, copy), el('p.facts-note', {}, `Or tell them the code: ${code}`)];
  }
}

const describe = ({ speed, credits, lockdown }: MatchOptions): string =>
  `game speed ${choices.speeds[speed].name.toLowerCase()}, ${credits.toLocaleString('en')} starting Credits, Grid Lockdown ${lockdown ? 'wins' : 'off'}`;

function onEnter(input: HTMLInputElement, run: () => void): void {
  input.onkeydown = (e) => {
    if (e.key === 'Enter') run();
  };
}
