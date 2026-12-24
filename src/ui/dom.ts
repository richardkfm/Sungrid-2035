/** Creates an element: `el('button.big', { title: 'Start' }, 'Start', child)`. */
export function el<K extends keyof HTMLElementTagNameMap>(what: K | `${K}.${string}`, attributes: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const [tag, ...classes] = what.split('.');
  const node = document.createElement(tag!) as HTMLElementTagNameMap[K];
  if (classes.length > 0) node.className = classes.join(' ');
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

/** Browser storage that may be blocked. Settings are then simply forgotten. */
export const storage = {
  read(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  write(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Private windows and strict settings refuse this.
    }
  },
};

/** Writes only when the text differs, so the browser has nothing to lay out again. */
export function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}
