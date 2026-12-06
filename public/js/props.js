import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { GROUP } from './physics.js';

// Pushable props with lightweight network ownership: whoever touches a group of
// props simulates it and streams it; everyone else follows. Untouched groups are
// simulated by the host.
export class Props {
  constructor(scene, physics) {
    this.scene = scene;
    this.physics = physics;
    this.list = [];
    this.byId = new Map();
    this.owners = {};
    this.myId = null;
    this.hostId = null;
    this.net = null;
    this.claimQueue = new Set();
    this.claimTimes = {};
    this.spawn();
  }

  // Pushable crates and a seesaw in the testing zone.
  spawn() {
    const wood = new THREE.MeshStandardMaterial({ color: 0xb07d46, roughness: 0.9 });
    const edge = new THREE.LineBasicMaterial({ color: 0x5a3a1c });
    [[-34, 1.2, 10], [-31, 1.2, 10], [-32.5, 3.6, 10], [-34, 1.2, 15]].forEach((pos, i) => {
      const mesh = this.add(`crate${i}`, 'crates', new THREE.BoxGeometry(2.4, 2.4, 2.4), wood,
        new CANNON.Box(new CANNON.Vec3(1.2, 1.2, 1.2)), 1.6, pos, 'prop');
      mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), edge));
    });
    const [sx, sz] = [-30, -10];
    const plank = this.add('plank0', 'seesaw', new THREE.BoxGeometry(14, 0.6, 5),
      new THREE.MeshStandardMaterial({ color: 0xf5cd30 }), new CANNON.Box(new CANNON.Vec3(7, 0.3, 2.5)), 4, [sx, 1.6, sz], 'prop');
    const anchor = new CANNON.Body({ mass: 0 });
    anchor.position.set(sx, 1.6, sz);
    this.physics.world.addBody(anchor);
    this.physics.world.addConstraint(new CANNON.HingeConstraint(anchor, plank.userData.body, {
      pivotA: new CANNON.Vec3(), pivotB: new CANNON.Vec3(),
      axisA: new CANNON.Vec3(0, 0, 1), axisB: new CANNON.Vec3(0, 0, 1), collideConnected: false,
    }));
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 1.2, 1.4, 4), new THREE.MeshStandardMaterial({ color: 0x635f62 }));
    stand.position.set(sx, 0.7, sz);
    this.scene.add(stand);
  }

  add(id, group, geometry, material, shape, mass, pos, materialName) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.position.fromArray(pos);
    this.scene.add(mesh);
    const body = new CANNON.Body({
      mass, shape, material: this.physics.materials[materialName],
      collisionFilterGroup: GROUP.PROP, linearDamping: 0.05, angularDamping: 0.1,
      sleepSpeedLimit: 0.25, sleepTimeLimit: 0.6,
    });
    body.position.set(...pos);
    this.physics.world.addBody(body);
    body.sleep();
    const prop = { id, group, mesh, body, mass, home: pos, homeQ: new CANNON.Quaternion(), target: null, sentAwake: false,
      prev: new THREE.Vector3(...pos), prevQ: new THREE.Quaternion() };
    body.userData = { prop };
    mesh.userData.body = body;
    body.addEventListener('collide', (e) => {
      const other = e.body.userData && e.body.userData.prop;
      if (other && other.group !== group && this.owners[group] === this.myId && this.myId &&
          body.velocity.length() > 1.5) this.claim(other.group);
    });
    this.list.push(prop);
    this.byId.set(id, prop);
    return mesh;
  }

  ownerOf(group) {
    return this.owners[group] || this.hostId;
  }

  mine(prop) {
    return !this.myId || this.ownerOf(prop.group) === this.myId;
  }

  // Safe to call from collision callbacks; applied after the physics step.
  claim(group) {
    if (this.myId) this.claimQueue.add(group);
  }

  setRole(prop) {
    const body = prop.body;
    const dynamic = this.mine(prop);
    if (dynamic === (body.type === CANNON.Body.DYNAMIC)) return;
    body.type = dynamic ? CANNON.Body.DYNAMIC : CANNON.Body.KINEMATIC;
    body.mass = dynamic ? prop.mass : 0;
    body.updateMassProperties();
    if (!dynamic) { body.velocity.setZero(); body.angularVelocity.setZero(); }
    prop.target = null;
    body.wakeUp();
  }

  setOwner(group, id) {
    if (id) this.owners[group] = id; else delete this.owners[group];
    this.list.filter((p) => p.group === group).forEach((p) => this.setRole(p));
  }

  connect(net, data) {
    this.net = net;
    this.myId = data.id;
    this.hostId = data.hostId;
    this.owners = {};
    for (const [g, id] of Object.entries(data.propOwners)) if (id) this.owners[g] = id;
    for (const [id, s] of Object.entries(data.propStates)) {
      const p = this.byId.get(id);
      if (!p) continue;
      p.body.position.set(s[0], s[1], s[2]);
      p.body.quaternion.set(s[3], s[4], s[5], s[6]);
      p.prev.copy(p.body.position);
      p.prevQ.copy(p.body.quaternion);
    }
    this.list.forEach((p) => this.setRole(p));
  }

  setHost(id) {
    this.hostId = id;
    this.list.forEach((p) => this.setRole(p));
  }

  receive(items) {
    for (const { id, s } of items) {
      const p = this.byId.get(id);
      if (p && !this.mine(p)) p.target = s;
    }
  }

  beforeStep() {
    for (const p of this.list) {
      const b = p.body;
      p.prev.copy(b.position);
      p.prevQ.copy(b.quaternion);
      if (this.mine(p)) {
        if (b.position.y < -30) this.reset(p);
        continue;
      }
      const s = p.target;
      if (!s) continue;
      const dx = s[0] - b.position.x, dy = s[1] - b.position.y, dz = s[2] - b.position.z;
      if (dx * dx + dy * dy + dz * dz > 64) b.position.set(s[0], s[1], s[2]);
      else b.velocity.set(dx * 12, dy * 12, dz * 12);
      const q = new THREE.Quaternion().copy(b.quaternion).slerp(new THREE.Quaternion(s[3], s[4], s[5], s[6]), 0.25);
      b.quaternion.set(q.x, q.y, q.z, q.w);
      b.aabbNeedsUpdate = true;
    }
  }

  afterStep() {
    const now = performance.now();
    for (const group of this.claimQueue) {
      if (this.owners[group] === this.myId) continue;
      if (now - (this.claimTimes[group] || 0) < 450) continue;
      this.claimTimes[group] = now;
      this.setOwner(group, this.myId); // optimistic; the server may overrule
      this.net.send('claim', group);
    }
    this.claimQueue.clear();
  }

  reset(p) {
    p.body.position.set(...p.home);
    p.body.quaternion.copy(p.homeQ);
    p.prevQ.copy(p.homeQ);
    p.body.velocity.setZero();
    p.body.angularVelocity.setZero();
    p.prev.copy(p.body.position);
    p.target = null;
    p.body.wakeUp();
  }

  send() {
    if (!this.net || !this.myId) return;
    const round = (v) => Math.round(v * 1000) / 1000;
    const out = [];
    for (const p of this.list) {
      if (!this.mine(p)) continue;
      const b = p.body;
      const awake = b.sleepState !== CANNON.Body.SLEEPING;
      if (!awake && !p.sentAwake) continue; // send one final resting state
      p.sentAwake = awake;
      out.push({ id: p.id, group: p.group, s: [b.position.x, b.position.y, b.position.z,
        b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w,
        b.velocity.x, b.velocity.y, b.velocity.z].map(round) });
    }
    if (out.length) this.net.send('props', out);
  }

  render(alpha) {
    const q = new THREE.Quaternion();
    for (const p of this.list) {
      p.mesh.position.copy(p.prev).lerp(p.body.position, alpha);
      p.mesh.quaternion.copy(p.prevQ).slerp(q.copy(p.body.quaternion), alpha);
    }
  }
}
