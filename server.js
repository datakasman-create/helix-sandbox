'use strict';
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const { Accounts, AccountError } = require('./server/accounts');
const { requestAllowed } = require('./server/hosts');

const PORT = Number(process.env.PORT) || 17257;
const MAX_BLOCKS = 600;
const MAX_PROPS = 200;
const TICK_MS = 50; // 20 snapshots per second
const ANIMS = new Set(['idle', 'walk', 'jump', 'fall', 'climb', 'ragdoll', 'dance', 'wave', 'point', 'cheer']);
const MIN_TOWER_SECONDS = 4;
const TOWER_TOP = 17; // a finish only counts from up here
const HISTORY = 40;   // chat messages replayed to people who join

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  maxHttpBufferSize: 1e5,
  // Only localhost and towerstats.com pages may open a connection.
  allowRequest: (req, done) => done(null, requestAllowed(req.headers)),
});

const accounts = new Accounts(process.env.DATA_FILE || path.join(__dirname, 'data', 'accounts.json'));
app.use((req, res, next) => {
  if (requestAllowed(req.headers)) next();
  else { res.statusCode = 403; res.end('Helix only runs on localhost and towerstats.com.'); }
});
app.use(express.static(path.join(__dirname, 'public')));
// Libraries are served from node_modules, so the game works without a CDN.
app.use('/vendor/three', express.static(path.join(__dirname, 'node_modules', 'three')));
app.use('/vendor/cannon-es', express.static(path.join(__dirname, 'node_modules', 'cannon-es')));

// Two separate worlds on one server: the main game and the Test Lab.
const createRoom = (name) => ({
  name,
  players: new Map(),   // id -> player
  blocks: new Map(),    // id -> block
  propOwners: {},       // group -> { id, at }
  propStates: {},       // propId -> [x,y,z,qx,qy,qz,qw,vx,vy,vz]
  history: [],
  nextBlockId: 1,
  hostId: null,
});
const rooms = { main: createRoom('main'), test: createRoom('test') };

// ---------- validation ----------
const num = (v, limit = 2000) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= limit;
const vec = (a, n, limit) => Array.isArray(a) && a.length === n && a.every((v) => num(v, limit));
const color = (c, fallback) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : fallback);
const key = (s) => typeof s === 'string' && /^[a-z]{1,12}\d{0,4}$/.test(s);
const clean = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);

function colors(c) {
  c = c || {};
  return {
    head: color(c.head, '#a3a2a5'),
    torso: color(c.torso, '#a3a2a5'),
    arms: color(c.arms, '#a3a2a5'),
    legs: color(c.legs, '#a3a2a5'),
  };
}

function limiter(perSecond) {
  let tokens = perSecond;
  let last = Date.now();
  return () => {
    const now = Date.now();
    tokens = Math.min(perSecond, tokens + ((now - last) / 1000) * perSecond);
    last = now;
    if (tokens < 1) return false;
    tokens -= 1;
    return true;
  };
}

const publicPlayer = (p) => ({
  id: p.id, name: p.name, colors: p.colors, look: p.account.look, state: p.state,
  number: p.account.number, hops: p.account.hops || 0, wipeouts: p.account.wipeouts, towers: p.account.towers, best: p.account.best,
});
const emit = (room, event, data) => io.to(room.name).emit(event, data);
const roster = (room) => emit(room, 'roster', [...room.players.values()].map(publicPlayer));

function electHost(room) {
  const list = [...room.players.values()];
  const next = list.find((p) => !p.hidden) || list[0];
  const id = next ? next.id : null;
  if (id !== room.hostId) {
    room.hostId = id;
    emit(room, 'host', id);
  }
}

function releaseProps(room, playerId) {
  for (const group of Object.keys(room.propOwners)) {
    if (room.propOwners[group].id === playerId) {
      delete room.propOwners[group];
      emit(room, 'propOwner', { group, id: null });
    }
  }
}

// ---------- accounts API ----------
const authLimits = new Map();
setInterval(() => authLimits.clear(), 60000).unref();

function api(route, handler, limited = true) {
  app.post(route, express.json({ limit: '2kb' }), async (req, res) => {
    if (limited) {
      const count = (authLimits.get(req.ip) || 0) + 1;
      authLimits.set(req.ip, count);
      if (count > 20) { res.status(429).json({ error: 'Too many tries. Wait a minute.' }); return; }
    }
    try {
      res.json(await handler(req.body || {}));
    } catch (err) {
      if (!(err instanceof AccountError)) console.error(route, err);
      res.status(400).json({ error: err instanceof AccountError ? err.message : 'Something went wrong.' });
    }
  });
}
const session = ({ account, token }) => ({ token, account: accounts.profile(account) });
api('/api/register', async (b) => session(await accounts.register(b.username, b.password)));
api('/api/login', async (b) => session(await accounts.login(b.username, b.password)));
api('/api/session', (b) => {
  const account = accounts.verify(b.token);
  if (!account) throw new AccountError('Your login expired. Enter your password again.');
  return session({ account, token: b.token });
}, false);
api('/api/logout', (b) => { accounts.logout(b.token); return { ok: true }; }, false);
// Everything below needs a valid login token.
const online = () => new Map([...Object.values(rooms)].flatMap((r) => [...r.players.values()].map((p) => [p.account.number, r.name])));
function authed(route, handler) {
  api(route, async (b) => {
    const account = accounts.verify(b.token);
    if (!account) throw new AccountError('Your login expired. Log in again.');
    return handler(account, b);
  }, false);
}
const profileOf = (account) => ({ account: accounts.profile(account) });
authed('/api/look', (a, b) => { accounts.setLook(a, b.look, b.colors && colors(b.colors)); return profileOf(a); });
authed('/api/claim', (a, b) => { accounts.claim(a, String(b.id)); return profileOf(a); });
authed('/api/about', (a, b) => { accounts.setAbout(a, b.about); return profileOf(a); });
authed('/api/password', async (a, b) => { await accounts.changePassword(a, b.current, b.next); return { ok: true }; });
const friendState = (a) => {
  const where = online();
  const mark = (p) => ({ ...p, online: where.get(p.number) || null });
  return { friends: accounts.people(a.friends).map(mark), requests: accounts.people(a.requests) };
};
authed('/api/friends', (a) => friendState(a));
authed('/api/friends/add', (a, b) => { accounts.requestFriend(a, b.username); return friendState(a); });
authed('/api/friends/accept', (a, b) => { accounts.acceptFriend(a, Number(b.number)); return friendState(a); });
authed('/api/friends/remove', (a, b) => { accounts.removeFriend(a, Number(b.number)); return friendState(a); });
authed('/api/groups', (a) => ({ groups: accounts.groupList(a) }));
authed('/api/groups/create', (a, b) => { accounts.createGroup(a, b.name, b.description); return { groups: accounts.groupList(a) }; });
authed('/api/groups/join', (a, b) => { accounts.joinGroup(a, Number(b.id)); return { groups: accounts.groupList(a) }; });
authed('/api/groups/leave', (a, b) => { accounts.leaveGroup(a, Number(b.id)); return { groups: accounts.groupList(a) }; });
app.get('/api/stats', (req, res) => res.json(accounts.stats()));
app.get('/api/servers', (req, res) => res.json({ main: rooms.main.players.size, test: rooms.test.players.size }));

// ---------- game ----------
io.on('connection', (socket) => {
  const allow = {
    state: limiter(40), chat: limiter(2), build: limiter(12), shoot: limiter(4),
    props: limiter(30), misc: limiter(20), look: limiter(8), hop: limiter(5),
  };
  let room = null;
  const me = () => room && room.players.get(socket.id);
  const on = (event, handler) => socket.on(event, (data, ack) => {
    try { handler(data, ack); } catch (err) { console.error(`[${event}]`, err.message); }
  });

  on('time', (_, ack) => { if (typeof ack === 'function') ack(Date.now()); });

  on('join', (data) => {
    if (me()) return;
    data = data || {};
    const account = accounts.verify(data.token);
    if (!account) { socket.emit('joinError', 'Please log in again.'); return; }
    room = data.room === 'test' ? rooms.test : rooms.main;
    // The same account in two windows gets a numbered name.
    const taken = new Set([...room.players.values()].map((p) => p.name));
    let name = account.username;
    for (let i = 2; taken.has(name); i++) name = `${account.username} (${i})`;
    account.colors = colors(data.colors);
    accounts.save();
    const player = { id: socket.id, name, account, colors: account.colors, state: null, hidden: false, towerStart: null };
    room.players.set(socket.id, player);
    socket.join(room.name);
    if (!room.hostId) room.hostId = socket.id;
    const owners = {};
    for (const g of Object.keys(room.propOwners)) owners[g] = room.propOwners[g].id;
    socket.emit('welcome', {
      id: socket.id, name, number: account.number, hostId: room.hostId, serverTime: Date.now(),
      totalAccounts: accounts.accounts.length, history: room.history,
      players: [...room.players.values()].map(publicPlayer),
      blocks: [...room.blocks.values()], propOwners: owners, propStates: room.propStates,
    });
    roster(room);
    emit(room, 'system', `#${account.number} ${name} joined the game`);
  });

  on('state', (s) => {
    const p = me();
    if (!p || !s || !allow.state()) return;
    if (!vec(s.p, 3) || !num(s.r, 100) || !ANIMS.has(s.a)) return;
    let g = null;
    if (s.g != null) {
      if (!Array.isArray(s.g) || s.g.length !== 6 || !s.g.every((part) => vec(part, 7))) return;
      g = s.g;
    }
    p.state = { p: s.p, r: s.r, a: s.a, c: num(s.c, 100) ? s.c : 0, g };
  });

  on('appearance', (c) => {
    const p = me();
    if (!p || !allow.look()) return;
    p.colors = p.account.colors = colors(c);
    accounts.save();
    roster(room);
  });

  on('chat', (text) => {
    const p = me();
    const msg = clean(text, 140);
    if (!p || !msg || !allow.chat()) return;
    const message = { id: p.id, name: p.name, text: msg };
    room.history.push(message);
    if (room.history.length > HISTORY) room.history.shift();
    emit(room, 'chat', message);
  });

  on('build', (b) => {
    if (!me() || !b || !vec(b.p, 3, 200) || !allow.build()) return;
    if (room.blocks.size >= MAX_BLOCKS) {
      const oldest = room.blocks.keys().next().value;
      room.blocks.delete(oldest);
      emit(room, 'blockRemoved', oldest);
    }
    const block = { id: room.nextBlockId++, p: b.p, color: color(b.color, '#c4281c') };
    room.blocks.set(block.id, block);
    emit(room, 'blockAdded', block);
  });

  on('deleteBlock', (id) => {
    if (!me() || !allow.misc()) return;
    if (room.blocks.delete(id)) emit(room, 'blockRemoved', id);
  });

  on('shoot', (s) => {
    if (!me() || !s || !vec(s.p, 3) || !vec(s.v, 3, 300) || !allow.shoot()) return;
    socket.to(room.name).emit('shot', { id: socket.id, p: s.p, v: s.v });
  });

  on('claim', (group) => {
    if (!me() || !key(group) || !allow.misc()) return;
    const current = room.propOwners[group];
    const now = Date.now();
    if (current && current.id !== socket.id && now - current.at < 400) {
      socket.emit('propOwner', { group, id: current.id });
      return;
    }
    if (!current && Object.keys(room.propOwners).length >= MAX_PROPS) return;
    room.propOwners[group] = { id: socket.id, at: now };
    emit(room, 'propOwner', { group, id: socket.id });
  });

  on('props', (list) => {
    if (!me() || !Array.isArray(list) || list.length > MAX_PROPS || !allow.props()) return;
    const accepted = [];
    for (const item of list) {
      if (!item || !key(item.id) || !key(item.group) || !vec(item.s, 10)) continue;
      const owner = room.propOwners[item.group] ? room.propOwners[item.group].id : room.hostId;
      if (owner !== socket.id) continue;
      if (!(item.id in room.propStates) && Object.keys(room.propStates).length >= MAX_PROPS) continue;
      room.propStates[item.id] = item.s;
      accepted.push(item);
    }
    if (accepted.length) socket.to(room.name).emit('props', accepted);
  });

  on('wipeout', () => {
    const p = me();
    if (!p || !allow.misc()) return;
    p.towerStart = null;
    if (room.name === 'test') return; // testing does not count towards stats
    p.account.wipeouts++;
    accounts.save();
    roster(room);
  });

  on('hop', () => {
    const p = me();
    if (!p || room.name !== 'main' || !allow.hop()) return;
    p.account.hops = (p.account.hops || 0) + 1;
    accounts.save();
    roster(room);
  });

  // The server times tower runs itself.
  on('towerStart', () => {
    const p = me();
    if (p && room.name === 'main' && allow.misc()) p.towerStart = Date.now();
  });

  on('towerFinish', () => {
    const p = me();
    if (!p || !p.towerStart || !p.state || p.state.p[1] < TOWER_TOP) return;
    const seconds = Math.round((Date.now() - p.towerStart) / 10) / 100;
    p.towerStart = null;
    if (seconds < MIN_TOWER_SECONDS) return;
    accounts.addRun(p.account, seconds);
    roster(room);
    emit(room, 'system', `#${p.account.number} ${p.name} finished the tower in ${seconds.toFixed(2)}s!`);
  });

  // Browsers freeze hidden tabs, so hand prop simulation to a visible player.
  on('visibility', (hidden) => {
    const p = me();
    if (!p || !allow.misc()) return;
    p.hidden = !!hidden;
    if (p.hidden) releaseProps(room, p.id);
    const host = room.players.get(room.hostId);
    if (!host || host.hidden) electHost(room);
  });

  socket.on('disconnect', () => {
    const p = me();
    if (!p) return;
    room.players.delete(socket.id);
    releaseProps(room, socket.id);
    if (room.hostId === socket.id) electHost(room);
    emit(room, 'left', socket.id);
    roster(room);
    emit(room, 'system', `${p.name} left the game`);
  });
});

setInterval(() => {
  for (const room of Object.values(rooms)) {
    if (!room.players.size) continue;
    const list = [];
    for (const p of room.players.values()) if (p.state) list.push([p.id, p.state]);
    io.to(room.name).volatile.emit('snapshot', { t: Date.now(), list });
  }
}, TICK_MS);

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => { if (accounts.timer) accounts.saveNow(); process.exit(0); });
}

server.listen(PORT, () => console.log(`Helix is running at http://localhost:${PORT}`));
