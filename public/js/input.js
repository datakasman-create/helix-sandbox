export class Input {
  constructor() {
    this.held = new Set();
    this.pressed = new Set();
    this.enabled = false;
    addEventListener('keydown', (e) => {
      if (!this.enabled || e.target instanceof HTMLInputElement) return;
      if (e.code === 'Space') { e.preventDefault(); document.activeElement?.blur(); }
      if (!e.repeat) this.pressed.add(e.code);
      this.held.add(e.code);
    });
    addEventListener('keyup', (e) => this.held.delete(e.code));
    addEventListener('blur', () => this.clear());
  }

  down(code) { return this.held.has(code); }

  consume(code) { return this.pressed.delete(code); }

  clear() {
    this.held.clear();
    this.pressed.clear();
  }
}
