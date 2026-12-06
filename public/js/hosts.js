// The game only connects from localhost, or from towerstats.com and its subdomains.
// The list lives in allowed-hosts.json, which the server reads too.
export function hostAllowed(hostname, config) {
  const host = String(hostname).toLowerCase();
  return config.local.includes(host) ||
    config.domains.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

export async function pageAllowed() {
  try {
    const config = await (await fetch('allowed-hosts.json')).json();
    return hostAllowed(location.hostname, config);
  } catch {
    return false; // fail closed
  }
}
