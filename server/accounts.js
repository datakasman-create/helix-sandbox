'use strict';
// Accounts and TowerStats, saved to a JSON file. Passwords are salted scrypt
// hashes; login tokens are stored only as SHA-256 hashes.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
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
    this.timer = null;
    this.pending = new Set(); // usernames being registered right now
    if (fs.existsSync(file)) {
      // A damaged file stops the server rather than being silently overwritten.
      this.accounts = JSON.parse(fs.readFileSync(file, 'utf8')).accounts;
    }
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
      this.accounts.push(account);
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
    const { number, username, created, wipeouts, towers, best, runs, colors } = account;
    const hops = account.hops || 0; // accounts made before hops were tracked
    return { number, username, created, hops, wipeouts, towers, best, runs, colors };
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
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify({ accounts: this.accounts }, null, 1));
    fs.renameSync(`${this.file}.tmp`, this.file);
  }
}

module.exports = { Accounts, AccountError };
