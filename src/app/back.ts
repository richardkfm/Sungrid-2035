// The back gesture of a phone, and the back button of any browser.

const MARK = 'sungrid-match';

/**
 * Keeps an extra entry in the browser history while a match is on, so that going back stays on this page.
 * Browsers skip entries that a page adds without the player touching it. So after a step back
 * the next entry has to wait for the next touch or click.
 */
export class BackGuard {
  /** True while the extra entry is the current one. It survives a reload. */
  private armed = history.state === MARK;

  /** `onBack` returns false when nothing holds the player here, and the browser then goes on to the page before. */
  constructor(onBack: () => boolean) {
    window.addEventListener('popstate', (e) => {
      const before = this.armed;
      this.armed = e.state === MARK;
      if (before && !this.armed && !onBack()) history.back();
    });
  }

  arm(): void {
    if (this.armed) return;
    history.pushState(MARK, '');
    this.armed = true;
  }
}
