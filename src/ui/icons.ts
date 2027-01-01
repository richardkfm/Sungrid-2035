// Line icons in one style, drawn for this game.
const PATHS = {
  build: '<path d="M3 21V10l6-4v15M9 21h12V12H9M13 16h4"/>',
  train: '<circle cx="12" cy="7" r="3.6"/><path d="M5 21v-3a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v3"/>',
  power: '<path d="M13 2 5 13h6l-1 9 9-12h-6z"/>',
  army: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  hack: '<path d="M4 5h16v11H4zM8 20h8M12 16v4M9 8.5l-2 2 2 2M15 8.5l2 2-2 2"/>',
  go: '<path d="M1 12h21M15 5l7 7-7 7"/>',
  back: '<path d="M23 12H2M9 5l-7 7 7 7"/>',
  bad: '<path d="M12 4 2.5 20h19zM12 10v4M12 17v.01"/>',
  good: '<path d="m5 13 4 4L19 7"/>',
  up: '<path d="m5 15 7-7 7 7"/>',
  locked: '<path d="M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4"/>',
  plain: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8v.01"/>',
};

export function icon(name: keyof typeof PATHS): Element {
  const box = document.createElement('template');
  box.innerHTML = `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true">${PATHS[name]}</svg>`;
  return box.content.firstElementChild!;
}
