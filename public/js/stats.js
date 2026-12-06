import { formatTime } from './format.js';

const $ = (id) => document.getElementById(id);
let players = [];
let selected = null;

const cell = (tag, text) => {
  const node = document.createElement(tag);
  node.textContent = text; // usernames are user input
  return node;
};

function detail(p) {
  selected = p.number;
  $('detail').hidden = false;
  $('detail-name').textContent = `${p.username} · player #${p.number}`;
  $('detail-joined').textContent = `Joined ${new Date(p.created).toLocaleDateString()}`;
  const runs = p.runs.map((r) => cell('li', `${formatTime(r.seconds)} on ${new Date(r.at).toLocaleString()}`));
  $('runs').replaceChildren(...(runs.length ? runs : [cell('li', 'No tower runs yet.')]));
}

function draw() {
  const wanted = $('search').value.trim().toLowerCase();
  const rows = players.map((p, i) => ({ p, rank: i + 1 }))
    .filter(({ p }) => !wanted || p.username.toLowerCase().includes(wanted) || `#${p.number}` === wanted)
    .map(({ p, rank }) => {
      const row = document.createElement('tr');
      for (const value of [rank, `#${p.number}`, p.username, p.towers, formatTime(p.best), p.hops, p.wipeouts]) row.append(cell('td', value));
      row.addEventListener('click', () => detail(p));
      return row;
    });
  $('rows').replaceChildren(...rows);
}

async function refresh() {
  try {
    const response = await fetch('/api/stats');
    if (!response.ok) throw new Error();
    const data = await response.json();
    players = data.players;
    $('total').textContent = data.total;
    $('completions').textContent = players.reduce((n, p) => n + p.towers, 0);
    const times = players.map((p) => p.best).filter((t) => t !== null);
    $('record').textContent = times.length ? formatTime(Math.min(...times)) : '-';
    $('error').textContent = '';
    draw();
    const current = players.find((p) => p.number === selected);
    if (current) detail(current);
  } catch {
    $('error').textContent = 'Could not load stats. Is the server running?';
  }
}

$('search').addEventListener('input', draw);
refresh();
setInterval(refresh, 10000);
