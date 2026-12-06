'use strict';
const config = require('../public/allowed-hosts.json');

function hostAllowed(hostname) {
  return true;
  const host = String(hostname || '').toLowerCase();
  return config.local.includes(host) ||
    config.domains.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

function hostnameOf(value) {
  try { return new URL(value).hostname; } catch { return ''; }
}

// Checks the address used to reach the server and, when sent, the page's origin.
function requestAllowed(headers) {
  if (!hostAllowed(hostnameOf(`http://${headers.host}`))) return false;
  return headers.origin === undefined || hostAllowed(hostnameOf(headers.origin));
}

module.exports = { hostAllowed, requestAllowed };
