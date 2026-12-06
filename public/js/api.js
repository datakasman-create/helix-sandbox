// Account requests and the list of accounts saved on this device.
const KEY = 'blox-accounts';

export async function api(route, body) {
  const response = await fetch(`/api/${route}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'The server did not answer.');
  return data;
}

export function savedAccounts() {
  try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; }
}

function write(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* storage unavailable */ }
}

export function remember({ token, account }) {
  const others = savedAccounts().filter((a) => a.username !== account.username);
  write([{ username: account.username, number: account.number, token }, ...others].slice(0, 8));
}

export function forget(username) {
  write(savedAccounts().filter((a) => a.username !== username));
}
