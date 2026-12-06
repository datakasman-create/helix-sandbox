// The Helix web portal: accounts, avatar, server browser and launch.
import { api, savedAccounts, remember, forget } from './api.js';
import { element, formatTime, read, write } from './format.js';

const $ = (id) => document.getElementById(id);
const PARTS = ['head', 'torso', 'arms', 'legs'];
const PRESETS = {
  grey: { head: '#a3a2a5', torso: '#a3a2a5', arms: '#a3a2a5', legs: '#a3a2a5' },
  classic: { head: '#f5cd30', torso: '#0d69ac', arms: '#f5cd30', legs: '#4b974b' },
  violet: { head: '#e8e0f5', torso: '#5b21b6', arms: '#e8e0f5', legs: '#2e1065' },
};
export const SERVERS = [
  { id: 'main', name: 'Testing Ground', text: 'Glitch zone and obby tower. Results count towards TowerStats.' },
  { id: 'test', name: 'Practice', text: 'The same map. Nothing is recorded.' },
];

export class Portal {
  constructor(allowed) {
    this.allowed = allowed;
    this.session = null;
    this.server = 'main';
    this.counts = {};
    this.query = '';
    this.onColors = this.onLaunch = () => {};
    this.setColorInputs(read('helix-colors', PRESETS.classic));
    this.bind();
    this.showPage('home');
    this.refreshAccount();
    if (!allowed) {
      $('blocked').hidden = false;
      this.status('This address is not allowed to connect.');
    }
  }

  async start() {
    const last = read('helix-last', {}).username;
    const saved = savedAccounts().find((a) => a.username === last);
    if (saved && this.allowed) await this.pick(saved);
    this.loadCommunity();
    this.refreshServers();
    setInterval(() => { if (!$('portal').hidden) this.refreshServers(); }, 5000);
  }

  bind() {
    document.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => this.showPage(b.dataset.page)));
    $('profile-slot').addEventListener('click', () => this.showPage('account'));
    $('search').addEventListener('input', (e) => {
      this.query = e.target.value.trim().toLowerCase();
      if (this.query) this.showPage('servers');
      this.drawServers();
    });
    const submit = async (route) => {
      if (!this.allowed) return;
      this.status('Please wait...');
      try {
        const session = await api(route, { username: $('username').value.trim(), password: $('password').value });
        $('password').value = '';
        this.use(session);
        this.showPage('home');
      } catch (err) { this.status(err.message); }
    };
    $('login-form').addEventListener('submit', (e) => { e.preventDefault(); submit('login'); });
    $('register').addEventListener('click', () => submit('register'));
    $('logout').addEventListener('click', () => this.logout());

    const changed = () => { write('helix-colors', this.colors()); this.drawPreview(); this.onColors(this.colors()); };
    PARTS.forEach((p) => $(`c-${p}`).addEventListener('input', changed));
    document.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => {
      const random = () => `#${Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0')}`;
      this.setColorInputs(PRESETS[b.dataset.preset] || Object.fromEntries(PARTS.map((p) => [p, random()])));
      changed();
    }));
    document.querySelectorAll('.play').forEach((b) => b.addEventListener('click', () => this.launch(this.server)));
    $('create-play').addEventListener('click', () => this.launch('test', 1));
  }

  showPage(name) {
    document.querySelectorAll('.page').forEach((page) => { page.hidden = page.id !== `page-${name}`; });
    document.querySelectorAll('.nav').forEach((b) => b.classList.toggle('active', b.dataset.page === name));
    if (name === 'account') this.drawAccounts();
  }

  // ---------- accounts ----------
  async pick(saved) {
    try {
      this.use(await api('session', { token: saved.token }));
      return true;
    } catch (err) {
      $('username').value = saved.username;
      this.status(err.message);
      return false;
    }
  }

  use(session) {
    this.session = session;
    remember(session);
    write('helix-last', { username: session.account.username });
    if (session.account.colors) this.setColorInputs(session.account.colors);
    this.status(`Logged in as #${session.account.number} ${session.account.username}.`);
    this.refreshAccount();
    this.drawAccounts();
    this.onColors(this.colors());
  }

  async logout() {
    if (!this.session) return;
    const { token, account } = this.session;
    await api('logout', { token }).catch(() => {});
    forget(account.username);
    write('helix-last', {});
    this.session = null;
    this.status('Logged out.');
    this.refreshAccount();
    this.drawAccounts();
  }

  refreshAccount() {
    const a = this.session?.account;
    $('hello').textContent = `Hello, ${a ? a.username : 'Guest'}!`;
    $('hello-big').textContent = `Hello, ${a ? a.username : 'Guest'}!`;
    $('tag').textContent = a ? `#${a.number} ${a.username}` : 'Not logged in';
    $('my-stats').replaceChildren(...[
      ['Tower completions', a ? a.towers : '-'],
      ['Best time', a ? formatTime(a.best) : '-'],
      ['Wall hops', a ? a.hops : '-'],
    ].map(([label, value]) => {
      const card = element('div', undefined, 'card');
      card.append(element('strong', String(value)), element('span', label));
      return card;
    }));
    $('logout').hidden = !a;
    document.querySelectorAll('.play').forEach((b) => { b.textContent = a ? '▶ Play' : 'Log in to play'; });
  }

  drawAccounts() {
    const rows = savedAccounts().map((saved) => {
      const row = element('div', undefined, 'account');
      const current = this.session?.account.username === saved.username;
      const choose = element('button', `#${saved.number} ${saved.username}${current ? '  (current)' : ''}`);
      choose.type = 'button';
      choose.addEventListener('click', async () => { if (await this.pick(saved)) this.showPage('home'); });
      const remove = element('button', '×');
      remove.type = 'button';
      remove.title = 'Remove from this device';
      remove.addEventListener('click', () => {
        if (current) { this.logout(); return; }
        api('logout', { token: saved.token }).catch(() => {});
        forget(saved.username);
        this.drawAccounts();
      });
      row.append(choose, remove);
      return row;
    });
    $('saved').replaceChildren(...(rows.length ? rows : [element('p', 'No saved accounts on this device yet.', 'muted')]));
  }

  // ---------- avatar ----------
  setColorInputs(colors) {
    for (const part of PARTS) if (colors[part]) $(`c-${part}`).value = colors[part];
    this.drawPreview();
  }

  colors() { return Object.fromEntries(PARTS.map((p) => [p, $(`c-${p}`).value])); }

  drawPreview() {
    const colors = this.colors();
    for (const part of PARTS) $('preview').style.setProperty(`--${part}`, colors[part]);
  }

  // ---------- servers and links ----------
  async refreshServers() {
    try {
      const response = await fetch('/api/servers');
      if (response.ok) this.counts = await response.json();
    } catch { /* server restarting */ }
    this.drawServers();
  }

  drawServers() {
    const found = SERVERS.filter((s) => `${s.name} ${s.text}`.toLowerCase().includes(this.query));
    const cards = found.map((s) => {
      const card = element('div', undefined, `server${s.id === this.server ? ' chosen' : ''}`);
      const join = element('button', 'Join', 'primary');
      join.type = 'button';
      join.addEventListener('click', () => this.launch(s.id));
      card.append(element('h3', s.name), element('p', s.text), element('span', `${this.counts[s.id] ?? 0} playing`, 'muted'), join);
      return card;
    });
    $('servers').replaceChildren(...(cards.length ? cards : [element('p', 'No servers match your search.', 'muted')]));
  }

  async loadCommunity() {
    let links = [];
    try { links = (await (await fetch('community.json')).json()).links; } catch { /* optional file */ }
    $('links').replaceChildren(...links.map((link) => {
      if (!/^https:\/\//.test(link.url)) return element('p', `${link.name}: no link set yet. Add it in public/community.json.`, 'muted');
      const a = element('a', link.name, 'link');
      a.href = link.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      return a;
    }));
  }

  // ---------- launch ----------
  launch(server, tool = 0) {
    if (!this.allowed) return;
    if (!this.session) { this.showPage('account'); this.status('Log in or create an account first.'); return; }
    this.server = server;
    $('portal').hidden = true;
    document.activeElement?.blur();
    this.onLaunch(server, tool);
  }

  rejected(message) {
    this.session = null;
    $('portal').hidden = false;
    this.refreshAccount();
    this.showPage('account');
    this.status(message);
  }

  status(text) { $('status').textContent = text; }
}
