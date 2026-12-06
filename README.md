# Helix

Blocky multiplayer physics testing ground: Three.js, cannon-es, Socket.io, Express.

## Run (Windows PowerShell, Node.js 18+)

```powershell
cd "$HOME\Downloads"
Expand-Archive .\blox-sandbox-v4.zip -DestinationPath .\blox-game -Force
cd .\blox-game\blox-sandbox
npm.cmd install
npm.cmd start
```

Open http://localhost:3000. Stop with Ctrl+C. Different port: `$env:PORT = 4000`.

## Allowed addresses

Only localhost and towerstats.com (with subdomains) may load or connect. The list is
`public/allowed-hosts.json`, used by both client and server. Opening the game through a
LAN IP address is therefore refused unless you add that address to "local". To host on
another domain you control, add it to "domains", and put the server behind HTTPS.

## Accounts

Usernames are unique, ignoring capitals. Players are numbered in sign-up order.
Accounts are stored in `data/accounts.json`; keep that folder when updating.
Stats page: http://localhost:3000/stats.html

## Controls

WASD move, Space jump, walk into a truss or an edge up to 1.2 studs wide to climb,
Q shift-lock (flick + Space at a brick seam to wall hop), R ragdoll, X reset,
1/2/3 tools, Enter or / chat, M menu, F3 debug panel and teleports.

## Structure

```
blox-sandbox/
  server.js
  server/   accounts.js  hosts.js
  public/
    index.html  style.css  stats.html  stats.css  face.png
    allowed-hosts.json  community.json  (add your Discord link here)
    js/
      boot.js main.js portal.js ui.js api.js hosts.js format.js stats.js network.js
      player.js collision.js climb.js animator.js avatar.js rigSpec.js ragdoll.js
      remote.js physics.js props.js tools.js effects.js camera.js input.js
      world.js studs.js sprites.js
      maps/ground.js
```
