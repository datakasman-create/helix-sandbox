'use strict';
// Accounts and TowerStats, saved to a JSON file. Passwords are salted scrypt
// hashes; login tokens are stored only as SHA-256 hashes.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const CATALOG = require('../public/catalog.json').items;
const ITEM = new Map(CATALOG.map((i) => [i.id, i]));
const { promisify } = require('util');

const scrypt = promisify(crypto.scrypt);
const USERNAME = /^[A-Za-z0-9_]{3,18}$/;
const TOKEN_LIFE = 30 * 24 * 3600 * 1000;
const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');

class AccountError extends Error {}

class Accounts {
  constructor(file) {
    this.file = file;
    this.accounts = [];
    this.groups = [];
    this.timer = null;
    this.pending = new Set(); // usernames being registered right now
    if (fs.existsSync(file)) {
      // A damaged file stops the server rather than being silently overwritten.
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      this.accounts = saved.accounts;
      this.groups = saved.groups || [];
    }
    this.accounts.forEach((a) => this.normalize(a)); // older files lack the newer fields
  }

  // Fills in fields that older account files do not have.
  normalize(a) {
    a.look = { hat: null, shirt: null, pants: null, face: 'face-classic', ...a.look };
    a.inventory = Array.isArray(a.inventory) ? a.inventory : [];
    for (const item of CATALOG) if (item.default && !a.inventory.includes(item.id)) a.inventory.push(item.id);
    a.friends = a.friends || [];
    a.requests = a.requests || [];
    a.about = a.about || '';
    return a;
  }

  find(username) {
    const wanted = String(username).toLowerCase();
    return this.accounts.find((a) => a.username.toLowerCase() === wanted) || null;
  }

  get(number) { return this.accounts.find((a) => a.number === number) || null; }

  async register(username, password) {
    if (typeof username !== 'string' || !USERNAME.test(username)) {
      throw new AccountError('Usernames are 3-18 letters, numbers or _.');
    }
    if (typeof password !== 'string' || password.length < 6 || password.length > 100) {
      throw new AccountError('Passwords need at least 6 characters.');
    }
    const key = username.toLowerCase();
    if (this.find(username) || this.pending.has(key)) throw new AccountError('That username is already taken.');
    this.pending.add(key);
    try {
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = (await scrypt(password, salt, 64)).toString('hex');
      const number = this.accounts.reduce((n, a) => Math.max(n, a.number), 0) + 1;
      const account = {
        number, username, salt, hash, created: Date.now(), tokens: [], colors: null,
        hops: 0, wipeouts: 0, towers: 0, best: null, runs: [],
      };
      this.accounts.push(this.normalize(account));
      const token = this.issueToken(account);
      this.saveNow();
      return { account, token };
    } finally {
      this.pending.delete(key);
    }
  }

  async login(username, password) {
    const account = typeof username === 'string' ? this.find(username) : null;
    if (!account || typeof password !== 'string' || password.length > 100) {
      throw new AccountError('Wrong username or password.');
    }
    const hash = await scrypt(password, account.salt, 64);
    if (!crypto.timingSafeEqual(hash, Buffer.from(account.hash, 'hex'))) {
      throw new AccountError('Wrong username or password.');
    }
    const token = this.issueToken(account);
    this.saveNow();
    return { account, token };
  }

  issueToken(account) {
    const token = crypto.randomBytes(32).toString('hex');
    account.tokens = account.tokens.filter((t) => t.expires > Date.now()).slice(-4);
    account.tokens.push({ hash: sha(token), expires: Date.now() + TOKEN_LIFE });
    return token;
  }

  verify(token) {
    if (typeof token !== 'string' || token.length !== 64) return null;
    const hash = sha(token);
    return this.accounts.find((a) => a.tokens.some((t) => t.hash === hash && t.expires > Date.now())) || null;
  }

  logout(token) {
    const account = this.verify(token);
    if (!account) return;
    account.tokens = account.tokens.filter((t) => t.hash !== sha(token));
    this.saveNow();
  }

  addRun(account, seconds) {
    account.towers++;
    account.best = account.best === null ? seconds : Math.min(account.best, seconds);
    account.runs.unshift({ seconds, at: Date.now() });
    account.runs.length = Math.min(account.runs.length, 10);
    this.save();
  }

  profile(account) {
    const { number, username, created, wipeouts, towers, best, runs, colors, look, inventory, about } = account;
    const hops = account.hops || 0; // accounts made before hops were tracked
    return { number, username, created, hops, wipeouts, towers, best, runs, colors, look, inventory, about,
      friendCount: account.friends.length, requestCount: account.requests.length };
  }

  // ---------- avatar and catalog ----------
  claim(account, id) {
    const item = ITEM.get(id);
    if (!item) throw new AccountError('That item does not exist.');
    if (account.inventory.includes(id)) return;
    if (item.towers && account.towers < item.towers) {
      throw new AccountError(`Finish the tower ${item.towers} time${item.towers === 1 ? '' : 's'} to unlock this.`);
    }
    account.inventory.push(id);
    this.save();
  }

  setLook(account, look = {}, colors) {
    const next = { ...account.look };
    for (const slot of ['hat', 'shirt', 'pants', 'face']) {
      if (!(slot in look)) continue;
      const id = look[slot];
      if (id === null && slot !== 'face') { next[slot] = null; continue; }
      const item = ITEM.get(id);
      if (!item || item.type !== slot || !account.inventory.includes(id)) throw new AccountError('You do not own that item.');
      next[slot] = id;
    }
    account.look = next;
    if (colors) account.colors = colors;
    this.save();
  }

  setAbout(account, text) {
    account.about = String(text || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 200);
    this.save();
  }

  async changePassword(account, current, next) {
    if (typeof next !== 'string' || next.length < 6 || next.length > 100) throw new AccountError('Passwords need at least 6 characters.');
    const hash = await scrypt(String(current).slice(0, 100), account.salt, 64);
    if (!crypto.timingSafeEqual(hash, Buffer.from(account.hash, 'hex'))) throw new AccountError('Your current password is wrong.');
    account.salt = crypto.randomBytes(16).toString('hex');
    account.hash = (await scrypt(next, account.salt, 64)).toString('hex');
    this.saveNow();
  }

  // ---------- friends: a request becomes a friendship when the other side accepts ----------
  requestFriend(account, username) {
    const other = this.find(username);
    if (!other) throw new AccountError('No player has that username.');
    if (other === account) throw new AccountError('You cannot add yourself.');
    if (account.friends.includes(other.number)) throw new AccountError('You are already friends.');
    if (account.requests.includes(other.number)) { this.acceptFriend(account, other.number); return; }
    if (!other.requests.includes(account.number)) other.requests.push(account.number);
    this.save();
  }

  acceptFriend(account, number) {
    const other = this.get(number);
    if (!other || !account.requests.includes(number)) throw new AccountError('That request is gone.');
    account.requests = account.requests.filter((n) => n !== number);
    for (const [a, b] of [[account, other], [other, account]]) {
      b.requests = b.requests.filter((n) => n !== a.number);
      if (!a.friends.includes(b.number)) a.friends.push(b.number);
    }
    this.save();
  }

  removeFriend(account, number) {
    account.requests = account.requests.filter((n) => n !== number);
    account.friends = account.friends.filter((n) => n !== number);
    const other = this.get(number);
    if (other) other.friends = other.friends.filter((n) => n !== account.number);
    this.save();
  }

  people(numbers) {
    return numbers.map((n) => this.get(n)).filter(Boolean).map((a) => ({ number: a.number, username: a.username, towers: a.towers }));
  }

  // ---------- groups ----------
  createGroup(account, name, description) {
    name = String(name || '').trim();
    if (name.length < 3 || name.length > 24 || /[\u0000-\u001f]/.test(name)) throw new AccountError('Group names are 3-24 characters.');
    if (this.groups.some((g) => g.name.toLowerCase() === name.toLowerCase())) throw new AccountError('That group name is taken.');
    if (this.groups.length >= 500) throw new AccountError('There are too many groups.');
    if (this.groups.filter((g) => g.members.includes(account.number)).length >= 10) throw new AccountError('You can be in 10 groups at most.');
    const id = this.groups.reduce((n, g) => Math.max(n, g.id), 0) + 1;
    this.groups.push({ id, name, description: String(description || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 120), owner: account.number, members: [account.number], created: Date.now() });
    this.save();
  }

  joinGroup(account, id) {
    const group = this.groups.find((g) => g.id === id);
    if (!group) throw new AccountError('That group does not exist.');
    if (!group.members.includes(account.number)) group.members.push(account.number);
    this.save();
  }

  leaveGroup(account, id) {
    const group = this.groups.find((g) => g.id === id);
    if (!group) return;
    group.members = group.members.filter((n) => n !== account.number);
    if (!group.members.length) this.groups = this.groups.filter((g) => g !== group);
    else if (group.owner === account.number) group.owner = group.members[0];
    this.save();
  }

  groupList(account) {
    return this.groups.map((g) => ({
      id: g.id, name: g.name, description: g.description, members: g.members.length,
      owner: (this.get(g.owner) || {}).username, joined: g.members.includes(account.number),
    })).sort((a, b) => b.members - a.members || a.id - b.id);
  }

  stats() {
    const players = this.accounts.map((a) => this.profile(a));
    players.sort((a, b) => b.towers - a.towers || (a.best ?? Infinity) - (b.best ?? Infinity) || a.number - b.number);
    return { total: players.length, players };
  }

  save() {
    if (!this.timer) this.timer = setTimeout(() => this.saveNow(), 1000);
  }

  saveNow() {
    clearTimeout(this.timer);
    this.timer = null;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify({ accounts: this.accounts, groups: this.groups }, null, 1));
    fs.renameSync(`${this.file}.tmp`, this.file);
  }
}

module.exports = { Accounts, AccountError };
