import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Touch } from '../../src/ui/touch.ts';

let said: string[];
let pad: EventTarget;

beforeEach(() => {
  vi.useFakeTimers();
  said = [];
  pad = Object.assign(new EventTarget(), { setPointerCapture: () => undefined });
  new Touch(pad as HTMLElement, {
    ready: () => true,
    hold: () => false,
    tap: (x, y) => said.push(`tap ${x} ${y}`),
    drag: (ax, ay, bx, by) => said.push(`drag ${bx - ax} ${by - ay}`),
    pinch: (factor) => said.push(`pinch ${factor}`),
    frame: (corners, done) => said.push(`frame ${corners?.join(' ') ?? 'none'}${done ? ' done' : ''}`),
  });
});
afterEach(() => vi.useRealTimers());

/** `at`: when the finger did it. The page may hear of it later. */
function finger(type: 'down' | 'move' | 'up', x: number, y: number, at: number, pointerId = 1): void {
  const event = new Event(`pointer${type}`);
  Object.defineProperties(event, { timeStamp: { value: at }, pointerId: { value: pointerId }, pointerType: { value: 'touch' }, clientX: { value: x }, clientY: { value: y } });
  pad.dispatchEvent(event);
}

test('a short press is a tap, a moving finger drags', () => {
  finger('down', 50, 50, 0);
  finger('up', 52, 50, 90);
  finger('down', 50, 50, 500);
  finger('move', 80, 60, 540);
  finger('up', 80, 60, 580);
  expect(said).toEqual(['tap 52 50', 'drag 30 10']);
});

test('holding still first draws a frame', () => {
  finger('down', 50, 50, 0);
  vi.advanceTimersByTime(500);
  finger('move', 120, 90, 520);
  finger('up', 120, 90, 600);
  expect(said).toEqual(['frame 30 30 70 70', 'frame 50 50 120 90', 'frame 50 50 120 90 done']);
});

test('on a slow page a drag and a tap are still what they were', () => {
  finger('down', 50, 50, 0);
  vi.advanceTimersByTime(500);
  finger('move', 80, 60, 40);
  finger('up', 80, 60, 80);
  finger('down', 50, 50, 1000);
  vi.advanceTimersByTime(500);
  finger('up', 50, 50, 1060);
  expect(said.filter((s) => !s.startsWith('frame'))).toEqual(['drag 30 10', 'tap 50 50']);
  expect(said.at(-2)).toBe('frame none done');
});

test('two fingers pinch, and the one that stays does nothing', () => {
  finger('down', 100, 100, 0, 1);
  finger('down', 200, 100, 10, 2);
  finger('move', 300, 100, 40, 2);
  finger('up', 300, 100, 60, 2);
  finger('move', 150, 100, 90, 1);
  finger('up', 150, 100, 99, 1);
  expect(said).toEqual(['drag 50 0', 'pinch 0.5']);
});
