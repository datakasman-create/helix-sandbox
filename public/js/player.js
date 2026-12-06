import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { GROUP, GRAVITY, raycast } from './physics.js';
import { Animator, EMOTES } from './animator.js';
import { Ragdoll } from './ragdoll.js';
import { Level } from './world.js';
import { HALF, HEIGHT, resolve, armClearance, isFree } from './collision.js';
import { senseClimb, senseSeam, mantleTarget } from './climb.js';

const WALK = 16, JUMP = 45, CLIMB = 11; // jump height = JUMP^2 / (2 * gravity) = 6.75 studs
const FALL_LIMIT = -110;
const COYOTE = 0.12, JUMP_BUFFER = 0.14;
const MANTLE_TIME = 0.22;
const SNAP = 0.35;           // stick to floors that drop away by this much in one step
const GROUND_GRACE = 0.08;
const HANG_GRACE = 0.1;
const FLICK = 0.45; // radians turned within 0.15s that counts as a wall-hop flick

// Cannon body used to push props and bump other players. Level walls and floors
// are handled by collision.js instead.
export function createPlayerBody(options) {
  const body = new CANNON.Body(options);
  body.addShape(new CANNON.Box(new CANNON.Vec3(HALF * 0.95, HEIGHT / 2, HALF * 0.95)), new CANNON.Vec3(0, HEIGHT / 2, 0));
  return body;
}

const approach = (value, target, step) =>
  value < target ? Math.min(value + step, target) : Math.max(value - step, target);

export class LocalPlayer {
  constructor(avatar, physics, level, props, effects) {
    Object.assign(this, { avatar, physics, level, props, effects });
    this.animator = new Animator(avatar);
    this.body = createPlayerBody({
      mass: 5, material: physics.materials.player, fixedRotation: true, allowSleep: false,
      collisionFilterGroup: GROUP.PLAYER,
      collisionFilterMask: GROUP.PROP | GROUP.REMOTE,
    });
    this.body.addEventListener('collide', (e) => {
      const prop = e.body.userData && e.body.userData.prop;
      if (prop) this.props.claim(prop.group);
    });
    physics.world.addBody(this.body);
    this.prev = new THREE.Vector3();
    this.yaw = Math.PI;
    this.net = null;
    this.ragdoll = null;
    this.spawnPoint = level.spawn;
    this.onNotice = this.onDeath = this.onFinish = () => {};
    this.invulnerable = 0;
    this.hops = 0;
    this.towerStart = null;
    this.towerTime = null;
    this.respawn();
  }

  respawn() {
    if (this.ragdoll) { this.ragdoll.destroy(); this.ragdoll = null; }
    this.avatar.attach();
    if (this.avatar.recover) this.avatar.finishRecover();
    if (!this.physics.world.bodies.includes(this.body)) this.physics.world.addBody(this.body);
    const s = this.spawnPoint;
    this.yaw = s.yaw ?? Math.PI;
    this.place(s.x + (Math.random() - 0.5), s.y, s.z + (Math.random() - 0.5));
    this.towerStart = null;
    this.onStartPad = false;
  }

  // Moves the character instantly and clears all movement state.
  place(x, y, z) {
    this.body.position.set(x, y, z);
    this.body.velocity.setZero();
    this.body.angularVelocity.setZero();
    this.body.force?.setZero();
    this.body.previousPosition?.copy(this.body.position);
    this.body.interpolatedPosition?.copy(this.body.position);
    this.prev.copy(this.body.position);
    this.avatar.root.position.copy(this.body.position);
    this.state = 'idle';
    this.groundGrace = 0;
    this.hangTime = 0;
    this.emote = null;
    this.stun = 0;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.jumpLock = 0;
    this.climbing = false;
    this.climbHit = null;
    this.climbCooldown = 0;
    this.climbSpeed = 0;
    this.mantle = null;
    this.grounded = false;
    this.floor = null;
    this.ground = null;
    this.stuckTime = 0;
    this.groundGap = 0;
    this.actualSpeed = 0;
    this.stride = 0;
    this.yawHistory = [];
    this.hopCooldown = 0;
    this.senseWidth = null;
    this.visualOffset = { x: 0, z: 0 };
  }

  teleport(station) {
    if (this.ragdoll) this.respawn();
    this.towerStart = null;
    this.yaw = station.yaw ?? this.yaw;
    this.place(station.x, station.y, station.z);
  }

  // Kill bricks, the void and X: one clean reset straight back to the spawn pad.
  die() {
    if (this.invulnerable > 0) return;
    this.respawn();
    this.invulnerable = 0.6;
    this.effects.oof();
    this.onDeath();
    if (this.net) this.net.send('wipeout');
  }

  startRagdoll(velocity) {
    this.avatar.root.position.copy(this.body.position);
    this.avatar.root.rotation.y = this.yaw;
    this.ragdoll = new Ragdoll(this.avatar, this.physics, velocity);
    this.physics.world.removeBody(this.body);
    this.climbing = false;
    this.mantle = null;
    this.emote = null;
    this.state = 'ragdoll';
  }

  toggleRagdoll() {
    if (!this.ragdoll) { this.startRagdoll(this.body.velocity.clone()); return; }
    // Stand up where the torso landed.
    const torso = this.ragdoll.bodies.torso.position;
    const hit = raycast(this.physics.world, { x: torso.x, y: torso.y + 1, z: torso.z }, { x: torso.x, y: torso.y - 8, z: torso.z });
    const y = hit ? hit.hitPointWorld.y + 0.05 : torso.y - 1;
    this.ragdoll.destroy();
    this.ragdoll = null;
    this.place(torso.x, y, torso.z);
    this.physics.world.addBody(this.body);
    this.avatar.root.position.copy(this.body.position);
    this.avatar.root.rotation.y = this.yaw;
    this.avatar.attach();
    this.stun = 0.3;
  }

  playEmote(name) {
    if (!EMOTES.includes(name) || this.ragdoll || this.climbing) return false;
    this.emote = name;
    return true;
  }

  knock(velocity) {
    if (this.invulnerable > 0) return;
    const push = { x: velocity.x * 0.35, y: Math.max(velocity.y * 0.2, 0) + 30, z: velocity.z * 0.35 };
    if (this.ragdoll) { this.ragdoll.push(push); return; }
    this.body.velocity.set(push.x, push.y, push.z);
    this.stun = 0.6;
    this.climbing = false;
    this.mantle = null;
    this.emote = null;
    this.jumpLock = 0.2;
  }

  // The level floor from the last step, otherwise a prop underfoot. Rays and
  // contacts together keep this steady on tilted and wobbling parts.
  findGround() {
    this.groundGap = 0;
    if (this.floor) return this.floor.body;
    const p = this.body.position;
    let body = null;
    let gap = Infinity;
    for (const [ox, oz] of [[0, 0], [0.8, 0.8], [-0.8, 0.8], [0.8, -0.8], [-0.8, -0.8]]) {
      const hit = raycast(this.physics.world, { x: p.x + ox, y: p.y + 0.7, z: p.z + oz },
        { x: p.x + ox, y: p.y - SNAP, z: p.z + oz }, GROUP.PROP);
      if (!hit || hit.hitNormalWorld.y <= 0.5) continue;
      const below = p.y - hit.hitPointWorld.y; // the highest point underfoot carries us
      if (below < gap) { gap = below; body = hit.body; }
    }
    if (body) { this.groundGap = Math.max(0, gap); return body; }
    for (const c of this.physics.world.contacts) {
      if (c.bi !== this.body && c.bj !== this.body) continue;
      const mine = c.bi === this.body;
      const up = mine ? -c.ni.y : c.ni.y; // ni points from bi to bj
      if (up > 0.5) return mine ? c.bj : c.bi;
    }
    return null;
  }

  // Runs after the physics step: keeps the character out of walls and floors.
  postStep(dt) {
    if (this.ragdoll || this.mantle) return;
    const body = this.body;
    let result = resolve(this.prev, body.position, this.level.boxes);
    // Walking down a ramp or riding a sinking platform: stay stuck to it.
    if (!result.floor && this.floor && this.jumpLock === 0 && this.stun === 0 && !this.climbing) {
      const down = resolve(result.position, { ...result.position, y: result.position.y - SNAP }, this.level.boxes);
      if (down.floor) result = { ...result, position: down.position, floor: down.floor, blocked: { ...result.blocked, y: true } };
    }
    // Squeezed between a moving part and a wall: the way out is a big shove, so you are crushed.
    if (result.position.y - this.prev.y > 2.5 && !this.climbing && this.invulnerable === 0) { this.die(); return; }
    body.position.set(result.position.x, result.position.y, result.position.z);
    for (const axis of ['x', 'y', 'z']) if (result.blocked[axis]) body.velocity[axis] = 0;
    const rising = this.jumpLock > 0 && body.velocity.y > 1;
    this.floor = rising || this.climbing ? null : result.floor;

    const carrier = this.carrierVelocity(this.floor);
    this.actualSpeed = Math.hypot((body.position.x - this.prev.x) / dt - carrier.x, (body.position.z - this.prev.z) / dt - carrier.z);
    // Safety net: if wedged on something and not moving vertically, allow jumping.
    const still = Math.abs(body.position.y - this.prev.y) < 0.004;
    this.stuckTime = still && !this.floor && !this.climbing ? this.stuckTime + dt : 0;
    body.aabbNeedsUpdate = true;
  }

  carrierVelocity(floor) {
    if (!floor) return { x: 0, y: 0, z: 0 };
    const v = floor.body.velocity;
    if (!floor.spin) return v;
    const c = floor.body.position;
    return { x: floor.spin * (this.body.position.z - c.z), y: 0, z: -floor.spin * (this.body.position.x - c.x) };
  }

  updateMantle(dt) {
    const m = this.mantle;
    m.t = Math.min(1, m.t + dt / MANTLE_TIME);
    // Rise first, then step forward, so nothing passes through the top corner.
    const up = Math.min(1, m.t * 1.7);
    const forward = Math.max(0, (m.t - 0.45) / 0.55);
    this.body.position.set(
      m.from.x + (m.to.x - m.from.x) * forward,
      m.from.y + (m.to.y + 0.05 - m.from.y) * up,
      m.from.z + (m.to.z - m.from.z) * forward,
    );
    this.body.velocity.setZero();
    this.state = 'climb';
    this.climbSpeed = CLIMB;
    if (m.t >= 1) { this.mantle = null; this.climbCooldown = 0.15; this.state = 'idle'; }
  }

  // Returns true while the character is attached to something climbable.
  updateClimb(dt, forwardInput, move) {
    const body = this.body;
    const v = body.velocity;
    let hit = null;
    this.senseWidth = null;
    if (this.climbCooldown === 0 && this.stun === 0) {
      let yaw = this.yaw;
      if (!this.climbing && move.lengthSq() > 0) yaw = Math.atan2(move.x, move.z);
      const sense = senseClimb(body.position, yaw, this.level.boxes, this.climbing);
      this.senseWidth = sense.width;
      hit = sense.hit;
    }

    if (!this.climbing) {
      if (!hit) return false;
      const into = -(move.x * hit.normal.x + move.z * hit.normal.z);
      if (into < 0.6 || (this.grounded && forwardInput < 0)) return false;
      this.climbing = true;
      this.emote = null;
    }

    if (!hit && this.climbSpeed <= 0 && this.stun === 0 && this.hangTime < HANG_GRACE) {
      this.hangTime += dt; // ride out a one-frame gap instead of slipping off
      v.set(0, GRAVITY * dt, 0);
      this.state = 'climb';
      return true;
    }
    if (!hit) { // lost contact
      const last = this.climbHit;
      this.climbing = false;
      if (last && this.climbSpeed > 0 && body.position.y > last.top - 0.8) {
        const to = mantleTarget(body.position, last);
        if (isFree({ ...to, y: to.y + 0.05 }, this.level.boxes)) {
          this.mantle = { t: 0, from: { x: body.position.x, y: body.position.y, z: body.position.z }, to };
          return true;
        }
        v.y = 32; // something is in the way: hop instead
        this.jumpLock = 0.2;
      }
      return false;
    }

    this.climbHit = hit;
    this.hangTime = 0;
    const n = hit.normal;
    this.yaw = Math.atan2(-n.x, -n.z);
    if (this.jumpBuffer > 0) { // jump off
      v.set(n.x * 14, JUMP * 0.8, n.z * 14);
      this.climbing = false;
      this.climbCooldown = 0.3;
      this.stun = 0.18;
      this.jumpBuffer = 0;
      this.effects.jump();
      return true;
    }
    const pushing = -(move.x * n.x + move.z * n.z) > 0.4;
    const direction = forwardInput || (pushing ? 1 : 0);
    if (this.grounded && direction < 0) { this.climbing = false; return false; }
    this.climbSpeed = direction * CLIMB;
    const pull = Math.max(-5, Math.min(5, (hit.centre - body.position[hit.other]) * 8));
    v.set(-n.x * 3, this.climbSpeed + GRAVITY * dt, -n.z * 3); // cancels gravity
    v[hit.other] = pull;
    this.state = 'climb';
    const before = Math.floor(this.stride / 2.2);
    this.stride += Math.abs(this.climbSpeed) * dt;
    if (Math.floor(this.stride / 2.2) !== before) this.effects.climb();
    return true;
  }

  // Classic wall hop: flick the camera while a brick seam is at your feet, and jump.
  updateWallHop(dt) {
    this.hopCooldown = Math.max(0, this.hopCooldown - dt);
    this.yawHistory.push(this.yaw);
    if (this.yawHistory.length > 9) this.yawHistory.shift();
    if (this.grounded || this.climbing || this.hopCooldown > 0 || this.jumpBuffer <= 0 || this.coyote > 0) return;
    if (this.body.velocity.y > 10) return;
    const turned = this.yawHistory.some((y) => Math.abs(Math.atan2(Math.sin(this.yaw - y), Math.cos(this.yaw - y))) > FLICK);
    if (!turned || !senseSeam(this.body.position, this.level.boxes)) return;
    this.coyote = COYOTE;
    this.hopCooldown = 0.2;
    this.hops++;
    if (this.net) this.net.send('hop');
  }

  // Spawn pads and the tower timer.
  updateZones(now) {
    const floor = this.floor;
    const p = this.body.position;
    if (floor && floor.checkpoint && this.spawnPoint !== floor.checkpoint) {
      this.spawnPoint = floor.checkpoint;
      this.effects.checkpoint();
      this.onNotice('Spawn point set');
    }
    const tower = this.level.tower;
    if (!tower) return;
    if (Level.touching(tower.start, p)) {
      this.towerStart = now;
      this.towerTime = null;
      this.onStartPad = true;
      return;
    }
    if (this.onStartPad && this.net) this.net.send('towerStart'); // timer begins on leaving
    this.onStartPad = false;
    if (this.towerStart !== null && floor === tower.finish) {
      this.towerTime = (now - this.towerStart) / 1000;
      this.towerStart = null;
      this.effects.win();
      this.onFinish(this.towerTime);
      if (this.net) { this.net.send('state', this.networkState()); this.net.send('towerFinish'); }
    }
  }

  // Runs once per fixed physics step.
  fixedUpdate(dt, input, camera, now) {
    this.invulnerable = Math.max(0, this.invulnerable - dt);
    if (this.ragdoll) {
      input.consume('Space');
      const torso = this.ragdoll.bodies.torso.position;
      if (torso.y < -40 || this.level.killBricks.some((b) => Level.near(b, torso, 1))) this.die();
      return;
    }

    const body = this.body;
    const v = body.velocity;
    this.prev.copy(body.position);
    this.stun = Math.max(0, this.stun - dt);
    this.jumpLock = Math.max(0, this.jumpLock - dt);
    this.climbCooldown = Math.max(0, this.climbCooldown - dt);
    if (this.mantle) { this.updateMantle(dt); return; }

    const forwardInput = (input.down('KeyW') ? 1 : 0) - (input.down('KeyS') ? 1 : 0);
    const sideInput = (input.down('KeyD') ? 1 : 0) - (input.down('KeyA') ? 1 : 0);
    const sin = Math.sin(camera.yaw), cos = Math.cos(camera.yaw);
    const move = new THREE.Vector3(-sin * forwardInput + cos * sideInput, 0, -cos * forwardInput - sin * sideInput);
    if (move.lengthSq() > 0) move.normalize();

    if (v.y < FALL_LIMIT) v.y = FALL_LIMIT;
    this.ground = this.jumpLock > 0 ? null : this.findGround();
    const supported = !!this.ground || (this.jumpLock === 0 && this.stuckTime > 0.2);
    this.groundGrace = supported ? GROUND_GRACE : this.jumpLock > 0 ? 0 : Math.max(0, this.groundGrace - dt);
    this.grounded = supported || (this.groundGrace > 0 && !this.climbing && v.y <= 2);
    this.coyote = this.grounded ? COYOTE : Math.max(0, this.coyote - dt);
    this.jumpBuffer = input.consume('Space') ? JUMP_BUFFER : Math.max(0, this.jumpBuffer - dt);
    if (move.lengthSq() > 0 || this.jumpBuffer > 0) this.emote = null;

    if (this.updateClimb(dt, forwardInput, move)) return;
    this.updateWallHop(dt);

    // ----- walking and air control -----
    const onLevel = this.floor && this.ground === this.floor.body;
    const carrier = this.carrierVelocity(onLevel ? this.floor : null);
    if (this.stun === 0) {
      const accel = (this.grounded ? 220 : 90) * dt;
      v.x = approach(v.x, move.x * WALK + carrier.x, accel);
      v.z = approach(v.z, move.z * WALK + carrier.z, accel);
    }

    if (this.jumpBuffer > 0 && this.coyote > 0 && this.stun === 0) {
      v.y = JUMP + Math.max(0, carrier.y);
      this.coyote = 0;
      this.jumpBuffer = 0;
      this.jumpLock = 0.15;
      this.grounded = false;
      this.effects.jump();
    } else if (this.grounded && this.stun === 0) {
      v.y = carrier.y;
      // Follow a prop that tilts or sinks away, instead of hovering and "falling".
      if (!onLevel && this.groundGap > 0.03) v.y = -Math.min(this.groundGap * 25, 9);
    }

    if (camera.locksFacing()) this.yaw = camera.yaw + Math.PI;
    else if (move.lengthSq() > 0) {
      const wanted = Math.atan2(move.x, move.z);
      const delta = Math.atan2(Math.sin(wanted - this.yaw), Math.cos(wanted - this.yaw));
      this.yaw += delta * Math.min(1, dt * 16);
    }

    if (!this.grounded && v.y > 2) this.state = 'jump';
    else if (!this.grounded && this.coyote < COYOTE - 0.05) this.state = v.y > 0 ? 'jump' : 'fall';
    else if (move.lengthSq() > 0 && this.actualSpeed > 2) this.state = 'walk';
    else this.state = this.emote || 'idle';

    if (this.state === 'walk' && this.grounded) {
      const before = Math.floor(this.stride / 4.6);
      this.stride += this.actualSpeed * dt;
      if (Math.floor(this.stride / 4.6) !== before) this.effects.step();
    }

    if (body.position.y < -40 || this.level.touchesKill(body.position)) this.die();
    else this.updateZones(now);
  }

  render(dt, alpha) {
    if (this.ragdoll) { this.ragdoll.render(); return; }
    const root = this.avatar.root;
    root.position.copy(this.prev).lerp(this.body.position, alpha);
    const attached = this.climbing || this.mantle;
    const offset = attached ? { x: 0, z: 0 } : armClearance(this.body.position, this.yaw, this.level.boxes);
    const ease = 1 - Math.exp(-25 * dt);
    this.visualOffset.x += (offset.x - this.visualOffset.x) * ease;
    this.visualOffset.z += (offset.z - this.visualOffset.z) * ease;
    root.position.x += this.visualOffset.x;
    root.position.z += this.visualOffset.z;
    root.rotation.y = this.yaw;
    this.animator.update(dt, this.state, this.climbSpeed);
  }

  networkState() {
    const round = (v) => Math.round(v * 1000) / 1000;
    const source = this.ragdoll ? this.ragdoll.bodies.torso.position : this.body.position;
    return {
      p: [source.x, source.y, source.z].map(round),
      r: round(Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw))),
      a: this.state,
      c: this.state === 'climb' ? this.climbSpeed : 0,
      g: this.ragdoll ? this.ragdoll.serialize() : null,
    };
  }
}
