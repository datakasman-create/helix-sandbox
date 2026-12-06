// The Helix web portal: accounts, profile, friends, catalog, inventory, avatar,
// groups, servers and launch.
import { api, savedAccounts, remember, forget } from './api.js';
import { element, formatTime, read, write } from './format.js';
import { AvatarView, Thumbnails } from './preview.js';

const $ = (id) => document.getElementById(id);
const PARTS = ['head', 'torso', 'arms', 'legs'];
const PRESETS = {
  grey: { head: '#a3a2a5', torso: '#a3a2a5', arms: '#a3a2a5', legs: '#a3a2a5' },
  classic: { head: '#f5cd30', torso: '#0d69ac', arms: '#f5cd30', legs: '#4b974b' },
  aurora: { head: '#e8fff9', torso: '#0f8f78', arms: '#e8fff9', legs: '#12303a' },
};
const GATED = new Set(['profile', 'friends', 'catalog', 'inventory', 'avatar', 'groups']);
const SLOTS = ['hat', 'shirt', 'pants', 'face'];
const SLOT_NAME = { hat: 'Hat', shirt: 'Shirt', pants: 'Pants', face: 'Face' };
export const SERVERS = [
  { id: 'main', name: 'Testing Ground', text: 'Glitch labs and the obby tower. Results count towards TowerStats.' },
  { id: 'test', name: 'Practice', text: 'The same map. Nothing is recorded.' },
];

export class Portal {
  constructor(allowed) {
    this.allowed = allowed;
    this.session = null;
    this.server = 'main';
    this.page = 'home';
    this.counts = {};
    this.query = '';
    this.catalog = [];
    this.cat = 'all';
    this.views = {};
    this.open = true;
    this.onColors = this.onLaunch = this.onSettings = () => {};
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
    try { this.catalog = (await (await fetch('catalog.json')).json()).items; } catch { /* catalog optional */ }
    const last = read('helix-last', {}).username;
    const saved = savedAccounts().find((a) => a.username === last);
    if (saved && this.allowed) await this.pick(saved);
    this.loadCommunity();
    this.refreshServers();
    setInterval(() => { if (this.open) this.refreshServers(); }, 5000);
  }

  // Called every frame while the portal is showing.
  tick(dt) {
    for (const view of Object.values(this.views)) view.update(dt);
  }

  view(id) {
    if (!this.views[id]) {
      try { this.views[id] = new AvatarView($(id)); } catch { return null; } // no WebGL: the page still works
      this.views[id].set(this.colors(), this.look());
    }
    return this.views[id];
  }

  look() { return this.session?.account.look || {}; }

  syncViews() {
    for (const view of Object.values(this.views)) view.set(this.colors(), this.look());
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

    // avatar
    PARTS.forEach((p) => $(`c-${p}`).addEventListener('input', () => this.colorsChanged()));
    document.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => {
      const random = () => `#${Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0')}`;
      this.setColorInputs(PRESETS[b.dataset.preset] || Object.fromEntries(PARTS.map((p) => [p, random()])));
      this.colorsChanged();
    }));
    for (const slot of SLOTS) $(`slot-${slot}`).addEventListener('change', (e) => this.wear(slot, e.target.value || null));
    document.querySelectorAll('.play').forEach((b) => b.addEventListener('click', () => this.launch(this.server)));
    $('create-play').addEventListener('click', () => this.launch('test', 1));
    $('studio-play').addEventListener('click', () => this.launch('test'));

    // profile, friends, groups, catalog, settings
    $('save-about').addEventListener('click', async () => { if (await this.call('about', { about: $('about').value }, true)) this.status('Saved.'); });
    $('friend-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = $('friend-name').value.trim();
      if (!name) return;
      const result = await this.call('friends/add', { username: name });
      if (result) { $('friend-name').value = ''; this.status('Request sent, or friendship made.'); this.drawFriends(result); }
    });
    $('group-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const result = await this.call('groups/create', { name: $('group-name').value, description: $('group-desc').value });
      if (result) { $('group-name').value = ''; $('group-desc').value = ''; this.drawGroups(result.groups); }
    });
    document.querySelectorAll('[data-cat]').forEach((b) => b.addEventListener('click', () => { this.cat = b.dataset.cat; this.drawCatalog(); }));
    const settings = read('helix-settings', { volume: 1, sensitivity: 1, shadows: true });
    for (const key of ['volume', 'sensitivity', 'shadows']) {
      const input = $(`ps-${key}`);
      const box = input.type === 'checkbox';
      if (box) input.checked = settings[key]; else input.value = settings[key];
      input.addEventListener('input', () => {
        settings[key] = box ? input.checked : Number(input.value);
        write('helix-settings', settings);
        this.onSettings(settings);
      });
    }
    $('pw-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (await this.call('password', { current: $('pw-current').value, next: $('pw-new').value }, true)) {
        $('pw-current').value = ''; $('pw-new').value = '';
        this.status('Password changed.');
      }
    });
  }

  showPage(name) {
    if (GATED.has(name) && !this.session) {
      name = 'account';
      this.status('Log in or create an account to use that page.');
    }
    this.page = name;
    document.querySelectorAll('.page').forEach((page) => { page.hidden = page.id !== `page-${name}`; });
    document.querySelectorAll('.nav').forEach((b) => b.classList.toggle('active', b.dataset.page === name));
    ({
      home: () => this.drawHome(), profile: () => this.drawProfile(), friends: () => this.loadFriends(),
      catalog: () => this.drawCatalog(), inventory: () => this.drawInventory(), avatar: () => this.drawAvatar(),
      groups: () => this.loadGroups(), account: () => this.drawAccounts(), servers: () => this.drawServers(),
    })[name]?.();
  }

  // Authenticated request. Returns the result, or null after showing the error.
  async call(route, body = {}, updateAccount = false) {
    try {
      const result = await api(route, { token: this.session.token, ...body });
      if (updateAccount && result.account) this.setAccount(result.account);
      return result;
    } catch (err) {
      this.status(err.message);
      if (/expired/i.test(err.message)) { this.session = null; this.refreshAccount(); this.showPage('account'); }
      return null;
    }
  }

  setAccount(account) {
    this.session.account = account;
    this.refreshAccount();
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
    this.syncViews();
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
    this.syncViews();
    this.drawAccounts();
  }

  refreshAccount() {
    const a = this.session?.account;
    const name = a ? a.username : 'Guest';
    $('hello').textContent = `Hello, ${name}!`;
    $('hello-big').textContent = `Hello, ${name}!`;
    $('tag').textContent = a ? `#${a.number} ${a.username}` : 'Not logged in';
    $('logout').hidden = !a;
    document.querySelectorAll('.play').forEach((b) => { b.textContent = a ? '▶  Play' : 'Log in to play'; });
  }

  drawAccounts() {
    const rows = savedAccounts().map((saved) => {
      const row = element('div', undefined, 'row-card');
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

  // ---------- home and profile ----------
  drawHome() {
    this.view('view-home');
    this.drawServers();
    this.loadHomeFriends();
  }

  async loadHomeFriends() {
    if (!this.session) { $('home-friends').replaceChildren(element('span', 'Log in to see your friends.', 'muted')); return; }
    const result = await this.call('friends');
    if (!result) return;
    const online = result.friends.filter((f) => f.online);
    $('home-friends').replaceChildren(...(online.length
      ? online.map((f) => element('span', `#${f.number} ${f.username}`, 'row-card'))
      : [element('span', result.friends.length ? 'None of your friends are online.' : 'No friends yet. Add some on the Friends page.', 'muted')]));
  }

  drawProfile() {
    const a = this.session.account;
    this.view('view-profile');
    $('p-name').textContent = a.username;
    $('p-tag').textContent = `Player #${a.number}`;
    $('about').value = a.about || '';
    $('my-stats').replaceChildren(...[
      ['Tower completions', a.towers], ['Best time', formatTime(a.best)], ['Wall hops', a.hops],
      ['Wipeouts', a.wipeouts], ['Friends', a.friendCount], ['Items owned', a.inventory.length],
    ].map(([label, value]) => {
      const card = element('div', undefined, 'card');
      card.append(element('strong', String(value)), element('span', label));
      return card;
    }));
  }

  // ---------- friends ----------
  async loadFriends() {
    const result = await this.call('friends');
    if (result) this.drawFriends(result);
  }

  drawFriends({ friends, requests }) {
    const button = (label, route, number) => {
      const b = element('button', label);
      b.type = 'button';
      b.addEventListener('click', async () => { const r = await this.call(route, { number }); if (r) this.drawFriends(r); });
      return b;
    };
    $('requests').replaceChildren(...(requests.length ? requests.map((p) => {
      const row = element('div', undefined, 'row-card');
      row.append(element('span', `#${p.number} ${p.username}`), button('Accept', 'friends/accept', p.number), button('Decline', 'friends/remove', p.number));
      return row;
    }) : [element('p', 'No requests.', 'muted')]));
    $('friend-list').replaceChildren(...(friends.length ? friends.map((p) => {
      const row = element('div', undefined, 'row-card');
      const name = element('span');
      name.append(element('i', '', `dot${p.online ? ' on' : ''}`), `#${p.number} ${p.username}`);
      row.append(name, element('span', p.online ? 'In game' : 'Offline', 'muted'), button('Remove', 'friends/remove', p.number));
      return row;
    }) : [element('p', 'No friends yet.', 'muted')]));
  }

  // ---------- groups ----------
  async loadGroups() {
    const result = await this.call('groups');
    if (result) this.drawGroups(result.groups);
  }

  drawGroups(groups) {
    $('group-list').replaceChildren(...(groups.length ? groups.map((g) => {
      const card = element('div', undefined, 'server');
      const b = element('button', g.joined ? 'Leave' : 'Join', g.joined ? '' : 'primary');
      b.type = 'button';
      b.addEventListener('click', async () => { const r = await this.call(g.joined ? 'groups/leave' : 'groups/join', { id: g.id }); if (r) this.drawGroups(r.groups); });
      card.append(element('h3', g.name), element('p', g.description || 'No description.', 'muted'),
        element('span', `${g.members} member${g.members === 1 ? '' : 's'} · by ${g.owner || 'unknown'}`, 'muted'), b);
      return card;
    }) : [element('p', 'No groups yet. Create the first one.', 'muted')]));
  }

  // ---------- catalog, inventory, avatar ----------
  owns(id) { return this.session.account.inventory.includes(id); }

  wearing(item) { return this.session.account.look[item.type] === item.id; }

  thumb(item, img) {
    try {
      this.thumbs ||= new Thumbnails();
      setTimeout(() => { img.src = this.thumbs.get(item); }, 0); // one at a time keeps the page responsive
    } catch { /* no WebGL */ }
  }

  itemCard(item, action) {
    const card = element('div', undefined, `item${this.wearing(item) ? ' worn' : ''}`);
    const img = element('img');
    img.alt = item.name;
    this.thumb(item, img);
    card.append(img, element('b', item.name), element('small', item.type), action);
    return card;
  }

  async wear(slot, id) {
    const look = { ...this.session.account.look, [slot]: id };
    this.session.account.look = look;
    this.syncViews();
    const result = await this.call('look', { look: { [slot]: id }, colors: this.colors() }, true);
    $('avatar-status').textContent = result ? 'Saved.' : 'Could not save.';
    if (this.page === 'catalog') this.drawCatalog();
    if (this.page === 'inventory') this.drawInventory();
    if (this.page === 'avatar') this.drawSlots();
  }

  drawCatalog() {
    document.querySelectorAll('[data-cat]').forEach((b) => b.classList.toggle('on', b.dataset.cat === this.cat));
    const account = this.session.account;
    $('catalog-grid').replaceChildren(...this.catalog.filter((i) => this.cat === 'all' || i.type === this.cat).map((item) => {
      const b = element('button');
      b.type = 'button';
      if (this.owns(item.id)) {
        const on = this.wearing(item);
        b.textContent = on ? 'Wearing' : 'Wear';
        b.disabled = on;
        b.addEventListener('click', () => this.wear(item.type, item.id));
      } else if (item.towers && account.towers < item.towers) {
        b.textContent = `Finish tower ×${item.towers}`;
        b.disabled = true;
      } else {
        b.textContent = 'Get (free)';
        b.className = 'primary';
        b.addEventListener('click', async () => { if (await this.call('claim', { id: item.id }, true)) this.drawCatalog(); });
      }
      return this.itemCard(item, b);
    }));
  }

  drawInventory() {
    const owned = this.catalog.filter((i) => this.owns(i.id));
    $('inventory-grid').replaceChildren(...owned.map((item) => {
      const on = this.wearing(item);
      const b = element('button', on ? (item.type === 'face' ? 'Wearing' : 'Take off') : 'Wear');
      b.type = 'button';
      b.disabled = on && item.type === 'face';
      b.addEventListener('click', () => this.wear(item.type, on ? null : item.id));
      return this.itemCard(item, b);
    }));
  }

  drawAvatar() {
    this.view('view-avatar');
    this.syncViews();
    this.drawSlots();
  }

  drawSlots() {
    const look = this.session.account.look;
    for (const slot of SLOTS) {
      const select = $(`slot-${slot}`);
      const choices = this.catalog.filter((i) => i.type === slot && this.owns(i.id));
      select.replaceChildren(...(slot === 'face' ? [] : [new Option(`No ${SLOT_NAME[slot].toLowerCase()}`, '')]), ...choices.map((i) => new Option(i.name, i.id)));
      select.value = look[slot] || '';
    }
  }

  // ---------- body colours ----------
  setColorInputs(colors) {
    for (const part of PARTS) if (colors[part]) $(`c-${part}`).value = colors[part];
  }

  colors() { return Object.fromEntries(PARTS.map((p) => [p, $(`c-${p}`).value])); }

  colorsChanged() {
    write('helix-colors', this.colors());
    this.syncViews();
    this.onColors(this.colors());
    if (!this.session) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(async () => {
      const result = await this.call('look', { look: {}, colors: this.colors() }, true);
      if (result) $('avatar-status').textContent = 'Saved.';
    }, 600);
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
    const build = () => found.map((s) => {
      const card = element('div', undefined, `server${s.id === this.server ? ' chosen' : ''}`);
      const join = element('button', 'Join', 'primary');
      join.type = 'button';
      join.addEventListener('click', () => this.launch(s.id));
      card.append(element('h3', s.name), element('p', s.text, 'muted'), element('span', `${this.counts[s.id] ?? 0} playing`, 'muted'), join);
      return card;
    });
    const empty = () => [element('p', 'No servers match your search.', 'muted')];
    $('servers').replaceChildren(...(found.length ? build() : empty()));
    $('home-servers').replaceChildren(...(found.length ? build() : empty()));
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
    this.open = false;
    $('portal').hidden = true;
    document.activeElement?.blur();
    this.onLaunch(server, tool);
  }

  rejected(message) {
    this.session = null;
    this.open = true;
    $('portal').hidden = false;
    this.refreshAccount();
    this.showPage('account');
    this.status(message);
  }

  status(text) { $('status').textContent = text; }
}
