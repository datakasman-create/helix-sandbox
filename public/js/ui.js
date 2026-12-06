// In-game HUD: menu, leaderboard, chat, hotbar and debug panel.
import { element, formatTime, read, write } from './format.js';

const $ = (id) => document.getElementById(id);
const SETTINGS = { volume: 1, sensitivity: 1, shadows: true, debug: true };

export class UI {
  constructor() {
    this.playing = false;
    this.onTool = this.onBlockColor = this.onChat = this.onShiftLock = () => {};
    this.onChatFocus = this.onReset = this.onSettings = this.onEmote = this.onTeleport = this.onHitboxes = this.onColors = () => {};
    this.settings = read('helix-settings', SETTINGS);
    this.bind();
  }

  show() {
    this.playing = true;
    for (const id of ['topbar', 'leaderboard', 'chat', 'hotbar']) $(id).hidden = false;
    $('debug').hidden = !this.settings.debug;
  }

  leave() { location.reload(); } // the simplest clean way back to the portal

  bind() {
    const click = (id, fn) => $(id).addEventListener('click', (e) => { e.currentTarget.blur(); fn(); });
    click('btn-menu', () => this.toggleEscape());
    click('btn-avatar', () => { $('escape').hidden = true; $('recolor').hidden = !$('recolor').hidden; });
    click('btn-lock', () => this.onShiftLock());
    click('btn-help', () => this.toggleHelp());
    click('resume', () => this.toggleEscape(false));
    click('reset', () => { this.toggleEscape(false); this.onReset(); });
    click('leave', () => this.leave());
    click('menu-help', () => { this.toggleEscape(false); this.toggleHelp(); });
    click('hitboxes', () => this.onHitboxes());
    click('profile-close', () => { $('profile').hidden = true; });
    click('recolor-close', () => { $('recolor').hidden = true; });
    document.querySelectorAll('[data-live]').forEach((input) => input.addEventListener('input', () => {
      this.onColors(Object.fromEntries([...document.querySelectorAll('[data-live]')].map((i) => [i.dataset.live, i.value])));
    }));
    document.querySelectorAll('[data-emote]').forEach((b) => b.addEventListener('click', () => {
      b.blur(); this.toggleEscape(false); this.onEmote(b.dataset.emote);
    }));
    document.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => { b.blur(); this.onTool(Number(b.dataset.tool)); }));
    $('block-color').addEventListener('input', (e) => this.onBlockColor(e.target.value));
    $('block-color').addEventListener('change', (e) => e.target.blur());

    for (const key of ['volume', 'sensitivity', 'shadows']) {
      const input = $(`set-${key}`);
      const box = input.type === 'checkbox';
      if (box) input.checked = this.settings[key]; else input.value = this.settings[key];
      input.addEventListener('input', () => {
        this.settings[key] = box ? input.checked : Number(input.value);
        write('helix-settings', this.settings);
        this.onSettings(this.settings);
      });
      input.addEventListener('change', () => input.blur());
    }

    const chat = $('chat-input');
    chat.addEventListener('focus', () => this.onChatFocus());
    chat.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        const text = chat.value.trim();
        if (text) this.onChat(text);
        chat.value = '';
        chat.blur();
      } else if (e.key === 'Escape') chat.blur();
    });
  }

  // Settings changed from the portal.
  setSettings(s) {
    Object.assign(this.settings, s);
    for (const key of ['volume', 'sensitivity', 'shadows']) {
      const input = $(`set-${key}`);
      if (input.type === 'checkbox') input.checked = s[key]; else input.value = s[key];
    }
    this.onSettings(this.settings);
  }

  setColors(colors) {
    document.querySelectorAll('[data-live]').forEach((i) => { i.value = colors[i.dataset.live]; });
  }

  focusChat(prefix = '') { $('chat-input').value = prefix; $('chat-input').focus(); }
  toggleHelp() { $('help').hidden = !$('help').hidden; }
  toggleEscape(show = $('escape').hidden) {
    if (!this.playing) return;
    $('escape').hidden = !show;
    if (show) { $('recolor').hidden = true; $('help').hidden = true; if (document.pointerLockElement) document.exitPointerLock(); }
  }
  toggleDebug() {
    $('debug').hidden = !$('debug').hidden;
    this.settings.debug = !$('debug').hidden;
    write('helix-settings', this.settings);
  }
  crosshair(on) { $('crosshair').hidden = !on; }
  shiftLock(on) { $('btn-lock').textContent = `Shift-Lock: ${on ? 'On' : 'Off'} (Q)`; }
  tool(slot) {
    document.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('active', Number(b.dataset.tool) === slot));
  }

  timer(text) {
    $('timer').hidden = !text;
    if (text) $('timer').textContent = text;
  }

  hopCounter(hops) {
    $('hop-counter').hidden = hops === null;
    if (hops !== null) $('hop-counter').textContent = `Wall hops: ${hops}`;
  }

  notice(text) {
    $('notice').textContent = text;
    $('notice').hidden = false;
    clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => { $('notice').hidden = true; }, 2200);
  }

  flash() {
    const node = $('flash');
    node.classList.remove('on');
    void node.offsetWidth; // restart the animation
    node.classList.add('on');
  }

  leaderboard(players, myId, total) {
    const rows = [...players].sort((a, b) => b.towers - a.towers || a.number - b.number).map((p) => {
      const row = element('button', undefined, `lb-row${p.id === myId ? ' me' : ''}`);
      row.type = 'button';
      for (const value of [`#${p.number} ${p.name}`, p.towers, p.wipeouts]) row.append(element('span', String(value)));
      row.addEventListener('click', () => { row.blur(); this.profile(p); });
      return row;
    });
    $('lb-body').replaceChildren(...rows);
    this.total = Math.max(total || this.total || 0, ...players.map((p) => p.number));
    $('lb-total').textContent = `${this.total} registered player${this.total === 1 ? '' : 's'}`;
  }

  profile(p) {
    $('profile-name').textContent = `#${p.number} ${p.name}`;
    $('profile-body').replaceChildren(
      element('div', `Tower completions: ${p.towers}`),
      element('div', `Best tower time: ${formatTime(p.best)}`),
      element('div', `Wall hops: ${p.hops}`),
      element('div', `Wipeouts: ${p.wipeouts}`),
    );
    $('profile').hidden = false;
  }

  clearChat() { $('chat-log').replaceChildren(); }

  chat(name, text) {
    this.line(`[${name}]: ${text}`);
  }

  system(text) { this.line(text, 'system'); }

  line(text, className) {
    const log = $('chat-log');
    log.append(element('div', text, className));
    while (log.children.length > 100) log.firstChild.remove();
    log.scrollTop = log.scrollHeight;
  }

  stations(list) {
    $('stations').replaceChildren(...list.map((station) => {
      const b = element('button', station.name);
      b.type = 'button';
      b.addEventListener('click', () => { b.blur(); this.onTeleport(station); });
      return b;
    }));
  }

  debug(lines) { if (!$('debug').hidden) $('debug-text').textContent = lines.join('\n'); }
}
