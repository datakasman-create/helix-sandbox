import { io } from '/socket.io/socket.io.esm.min.js';

export class Network {
  // `allowed` comes from the host check: no socket is ever created otherwise.
  constructor(allowed) {
    this.socket = allowed ? io() : null;
    this.offset = 0;
    this.bestRtt = Infinity;
    this.joinData = null;
    this.joined = false;
    if (!this.socket) return;
    this.socket.on('connect', () => {
      this.bestRtt = Infinity;
      for (let i = 0; i < 5; i++) setTimeout(() => this.syncClock(), i * 250);
      if (this.joinData) this.socket.emit('join', this.joinData()); // rejoin after a reconnect
    });
    this.socket.on('welcome', () => { this.joined = true; });
    this.socket.on('joinError', () => { this.joinData = null; });
    this.socket.on('disconnect', () => { this.joined = false; });
    setInterval(() => { this.bestRtt += 5; this.syncClock(); }, 5000);
  }

  syncClock() {
    const sent = Date.now();
    this.socket.emit('time', null, (server) => {
      const now = Date.now();
      const rtt = now - sent;
      if (rtt <= this.bestRtt) { this.bestRtt = rtt; this.offset = server + rtt / 2 - now; }
    });
  }

  now() { return Date.now() + this.offset; }

  join(getData) {
    if (!this.socket) return;
    this.joinData = getData;
    if (this.socket.connected) this.socket.emit('join', getData());
  }

  on(event, handler) { this.socket?.on(event, handler); }

  send(event, data) {
    if (this.joined) this.socket.emit(event, data);
  }
}
