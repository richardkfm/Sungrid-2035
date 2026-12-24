/** Creates an element: `el('button.big', { title: 'Start' }, 'Start', child)`. */
export function el<K extends keyof HTMLElementTagNameMap>(what: K | `${K}.${string}`, attributes: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const [tag, ...classes] = what.split('.');
  const node = document.createElement(tag!) as HTMLElementTagNameMap[K];
  if (classes.length > 0) node.className = classes.join(' ');
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

/** Writes only when the text differs, so the browser has nothing to lay out again. */
export function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}
