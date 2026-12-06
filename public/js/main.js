import * as THREE from 'three';
import { createPhysics, FIXED_DT } from './physics.js';
import { Level } from './world.js';
import { Props } from './props.js';
import { Avatar } from './avatar.js';
import { LocalPlayer } from './player.js';
import { RemotePlayer } from './remote.js';
import { Input } from './input.js';
import { OrbitCamera } from './camera.js';
import { Tools } from './tools.js';
import { Effects } from './effects.js';
import { Network } from './network.js';
import { UI } from './ui.js';
import { Portal } from './portal.js';
import { pageAllowed } from './hosts.js';
import { formatTime } from './format.js';
import { EMOTES } from './animator.js';
import { HALF, HEIGHT } from './collision.js';

const allowed = await pageAllowed();

// ---------- rendering ----------
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x7cc6ee);
scene.fog = new THREE.Fog(0x7cc6ee, 170, 360);
const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 600);
scene.add(new THREE.HemisphereLight(0xffffff, 0x556655, 1.0));
const sun = new THREE.DirectionalLight(0xfff4e0, 2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 220 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// ---------- game objects ----------
const physics = createPhysics();
const level = new Level(scene, physics);
const props = new Props(scene, physics);
const effects = new Effects();
const ui = new UI();
const portal = new Portal(allowed);
const input = new Input();
const orbit = new OrbitCamera(camera, canvas, level);
const avatar = new Avatar(scene, '', portal.colors());
const player = new LocalPlayer(avatar, physics, level, props, effects);
const remotes = new Map();
const tools = new Tools({ scene, physics, level, props, player, camera, orbit, effects, remotes });
const net = new Network(allowed);
let myId = null;
let room = 'main';

// ---------- networking ----------
function syncRemotes(list) {
  for (const info of list) {
    if (info.id === myId) continue;
    const existing = remotes.get(info.id);
    if (existing) {
      existing.avatar.setColors(info.colors);
      if (JSON.stringify(existing.avatar.look) !== JSON.stringify(info.look)) existing.avatar.setLook(info.look);
    } else remotes.set(info.id, new RemotePlayer(scene, physics, level, info));
  }
  const ids = new Set(list.map((p) => p.id));
  for (const id of remotes.keys()) if (!ids.has(id)) removeRemote(id);
}
function removeRemote(id) {
  remotes.get(id)?.dispose();
  remotes.delete(id);
}

net.on('disconnect', () => { if (myId) ui.system('Connection lost. Reconnecting...'); });
net.on('joinError', (message) => portal.rejected(message));
net.on('welcome', (data) => {
  myId = data.id;
  player.net = tools.net = net;
  avatar.setName(`#${data.number} ${data.name}`);
  [...remotes.keys()].forEach(removeRemote);
  syncRemotes(data.players);
  tools.clearBlocks();
  data.blocks.forEach((b) => tools.addBlock(b));
  props.connect(net, data);
  ui.leaderboard(data.players, myId, data.totalAccounts);
  ui.clearChat(); // the server replays recent history, so nothing is shown twice
  data.history.forEach((m) => ui.chat(m.name, m.text));
  ui.system(room === 'test' ? 'Practice server: nothing is recorded.' : `Welcome to the Testing Ground, #${data.number} ${data.name}.`);
  net.send('visibility', document.hidden);
});
net.on('roster', (list) => { if (!myId) return; syncRemotes(list); ui.leaderboard(list, myId); });
net.on('left', removeRemote);
net.on('snapshot', ({ t, list }) => { for (const [id, state] of list) remotes.get(id)?.push(t, state); });
net.on('chat', ({ id, name, text }) => {
  if (!myId) return;
  ui.chat(name, text);
  (id === myId ? avatar : remotes.get(id)?.avatar)?.say(text);
});
net.on('system', (text) => { if (myId) ui.system(text); });
net.on('blockAdded', (b) => { if (myId) tools.addBlock(b); });
net.on('blockRemoved', (id) => tools.removeBlock(id));
net.on('shot', ({ p, v }) => { if (myId && !document.hidden) tools.spawnProjectile(p, v, false); });
net.on('host', (id) => { if (myId) props.setHost(id); });
net.on('propOwner', ({ group, id }) => { if (myId) props.setOwner(group, id); });
net.on('props', (items) => { if (myId) props.receive(items); });
document.addEventListener('visibilitychange', () => net.send('visibility', document.hidden));

// ---------- UI wiring ----------
function equip(slot) { ui.tool(tools.equip(slot)); }
function emote(name) {
  if (!player.playEmote(name)) ui.notice('You cannot emote right now');
}
let colorTimer = 0;
function recolor(colors) {
  avatar.setColors(colors);
  clearTimeout(colorTimer); // colour pickers fire continuously while dragging
  colorTimer = setTimeout(() => net.send('appearance', colors), 200);
}
portal.onColors = recolor;
ui.onColors = (colors) => { portal.setColorInputs(colors); recolor(colors); };
portal.onLaunch = (server, tool) => {
  room = server;
  effects.unlock();
  input.enabled = true;
  ui.show();
  ui.setColors(portal.colors());
  avatar.setColors(portal.colors());
  avatar.setLook(portal.look());
  if (tool) equip(tool);
  net.join(() => ({ token: portal.session.token, room, colors: portal.colors() }));
};
ui.onSettings = (s) => {
  effects.volume = s.volume;
  orbit.sensitivity = s.sensitivity;
  sun.castShadow = s.shadows;
};
ui.onSettings(ui.settings);
portal.onSettings = (s) => ui.setSettings(s);
ui.onTool = equip;
ui.onEmote = emote;
ui.onReset = () => player.die();
ui.onTeleport = (station) => player.teleport(station);
ui.onBlockColor = (c) => { tools.blockColor = c; };
ui.onShiftLock = () => orbit.toggleShiftLock();
ui.onChat = (text) => {
  const command = /^\/e\s+(\w+)$/i.exec(text);
  if (!command) { net.send('chat', text); return; }
  if (EMOTES.includes(command[1].toLowerCase())) emote(command[1].toLowerCase());
  else ui.system(`Emotes: ${EMOTES.join(', ')}`);
};
ui.onChatFocus = () => { input.clear(); if (document.pointerLockElement) document.exitPointerLock(); };
orbit.onLockChange = () => ui.shiftLock(orbit.shiftLock);
player.onNotice = (text) => ui.notice(text);
player.onDeath = () => ui.flash();
player.onFinish = (seconds) => ui.notice(`Tower complete: ${formatTime(seconds)}`);
ui.stations(level.stations);

// ---------- debug ----------
const hitboxes = new THREE.Group();
hitboxes.visible = false;
scene.add(hitboxes);
const wire = new THREE.MeshBasicMaterial({ color: 0xff00ff, wireframe: true });
const playerBox = new THREE.Mesh(new THREE.BoxGeometry(HALF * 2, HEIGHT, HALF * 2), wire);
hitboxes.add(playerBox);
ui.onHitboxes = () => { hitboxes.visible = !hitboxes.visible; };

addEventListener('keydown', (e) => {
  if (!input.enabled || e.repeat || e.target instanceof HTMLInputElement) return;
  if (e.key === 'Enter' || e.key === '/') { e.preventDefault(); ui.focusChat(e.key === '/' ? '/' : ''); }
  else if (e.code === 'F3' || e.code === 'Backquote') { e.preventDefault(); ui.toggleDebug(); }
  else if (e.code === 'Escape' || e.code === 'KeyM') ui.toggleEscape();
});
canvas.addEventListener('pointerdown', (e) => {
  document.activeElement?.blur();
  if (e.button !== 0 || !input.enabled) return;
  if (orbit.locksFacing() && !orbit.locked) { orbit.requestLock(); return; }
  tools.use();
});

function hotkeys() {
  if (input.consume('KeyQ')) orbit.toggleShiftLock();
  if (input.consume('KeyR')) player.toggleRagdoll();
  if (input.consume('KeyX')) player.die();
  if (input.consume('KeyH')) ui.toggleHelp();
  for (const slot of [1, 2, 3]) if (input.consume(`Digit${slot}`)) equip(slot);
}

// ---------- main loop ----------
let last = performance.now();
let accumulator = 0;
let stateTimer = 0;
let propTimer = 0;
let fps = 60;
const focus = new THREE.Vector3();

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.max(0, Math.min((now - last) / 1000, 0.1));
  last = now;
  if (dt > 0) fps += (1 / dt - fps) * 0.05;
  if (portal.open) { portal.tick(dt); return; } // nothing to simulate or draw behind the portal
  hotkeys();

  accumulator += dt;
  while (accumulator >= FIXED_DT) {
    accumulator -= FIXED_DT;
    level.step((net.now() / 1000 - accumulator) % 100000);
    props.beforeStep();
    player.fixedUpdate(FIXED_DT, input, orbit, net.now());
    tools.fixedUpdate(FIXED_DT);
    physics.world.step(FIXED_DT);
    player.postStep(FIXED_DT);
    props.afterStep();
    if (!player.ragdoll && player.stun === 0) {
      const swing = level.ballHit(player.body.position);
      if (swing) { player.knock(swing); effects.hit(); }
    }
  }
  const alpha = accumulator / FIXED_DT;
  input.pressed.forEach((code) => { if (code !== 'Space') input.pressed.delete(code); });

  level.render();
  props.render(alpha);
  player.render(dt, alpha);
  const serverNow = net.now();
  remotes.forEach((r) => r.update(dt, serverNow));

  avatar.focus(focus);
  orbit.update(focus);
  avatar.setFirstPerson(orbit.firstPerson);
  avatar.update(dt, camera);
  remotes.forEach((r) => r.avatar.update(dt, camera));
  tools.render();
  ui.crosshair(input.enabled && (orbit.shiftLock || orbit.firstPerson));

  if (player.towerStart !== null) ui.timer(`Tower ${formatTime((net.now() - player.towerStart) / 1000)}`);
  else ui.timer(player.towerTime === null ? '' : `Finished in ${formatTime(player.towerTime)}`);

  ui.hopCounter(ui.playing && level.inZone(player.body.position) ? player.hops : null);
  playerBox.position.copy(player.body.position);
  playerBox.position.y += HEIGHT / 2;
  const p = player.body.position, v = player.body.velocity;
  ui.debug([
    `fps ${fps.toFixed(0)}`,
    `pos ${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)}`,
    `vel ${v.x.toFixed(1)} ${v.y.toFixed(1)} ${v.z.toFixed(1)}`,
    `state ${player.state}  grounded ${player.grounded ? 'yes' : 'no'}`,
    `climbing ${player.climbing ? player.climbHit?.type : 'no'}`,
    `surface ahead ${player.senseWidth === null ? '-' : `${player.senseWidth.toFixed(2)} wide`}`,
    `wall hops ${player.hops}`,
  ]);

  sun.position.set(focus.x + 40, focus.y + 80, focus.z + 30);
  sun.target.position.copy(focus);

  stateTimer += dt;
  if (stateTimer >= 0.05) { stateTimer = 0; net.send('state', player.networkState()); }
  propTimer += dt;
  if (propTimer >= 0.066) { propTimer = 0; props.send(); }

  renderer.render(scene, camera);
}
requestAnimationFrame(frame);
portal.start();
