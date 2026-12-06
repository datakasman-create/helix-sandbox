export const formatTime = (s) => (s === null || s === undefined ? '-' : `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`);

// Always textContent, never innerHTML: names and messages come from players.
export function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function read(key, fallback) {
  try { return { ...fallback, ...JSON.parse(localStorage.getItem(key)) }; } catch { return { ...fallback }; }
}

export function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ }
}
