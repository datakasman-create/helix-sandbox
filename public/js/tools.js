import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { GROUP, GRAVITY } from './physics.js';

const BLOCK = 2;
const SPEED = 110;
const COOLDOWN = 0.35;

export class Tools {
  constructor({ scene, physics, level, props, player, camera, orbit, effects, remotes }) {
    Object.assign(this, { scene, physics, level, props, player, camera, orbit, effects, remotes });
    this.active = 0;
    this.blocks = new Map();
    this.projectiles = [];
    this.cooldown = 0;
    this.net = null;
    this.ray = new THREE.Raycaster();
    this.preview = new THREE.Mesh(new THREE.BoxGeometry(BLOCK, BLOCK, BLOCK),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.35, depthWrite: false }));
    this.preview.visible = false;
    scene.add(this.preview);
    this.blockColor = '#c4281c';
    this.ballGeometry = new THREE.SphereGeometry(0.5, 16, 12);
    this.ballMaterial = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.4 });
  }

  equip(slot) {
    this.active = this.active === slot ? 0 : slot;
    return this.active;
  }

  addBlock({ id, p, color }) {
    if (this.blocks.has(id)) return;
    const box = this.level.addBox({ size: [BLOCK, BLOCK, BLOCK], pos: p, color });
    box.mesh.userData.blockId = id;
    const outline = new THREE.LineSegments(new THREE.EdgesGeometry(box.mesh.geometry),
      new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35 }));
    box.mesh.add(outline);
    box.outline = outline;
    this.blocks.set(id, box);
  }

  removeBlock(id) {
    const box = this.blocks.get(id);
    if (!box) return;
    this.scene.remove(box.mesh);
    this.physics.world.removeBody(box.body);
    box.mesh.geometry.dispose();
    box.mesh.material.dispose();
    box.outline.geometry.dispose();
    box.outline.material.dispose();
    this.level.solids.splice(this.level.solids.indexOf(box.mesh), 1);
    this.level.boxes.splice(this.level.boxes.findIndex((b) => b.body === box.body), 1);
    this.blocks.delete(id);
    this.props.list.forEach((p) => p.body.wakeUp()); // things resting on it must fall
  }

  clearBlocks() {
    [...this.blocks.keys()].forEach((id) => this.removeBlock(id));
  }

  pick() {
    this.ray.setFromCamera(this.orbit.aim(), this.camera);
    this.ray.far = 500;
    const targets = [...this.level.solids, ...this.props.list.map((p) => p.mesh)];
    return this.ray.intersectObjects(targets, false)[0] || null;
  }

  placement(hit) {
    if (!hit || !hit.face) return null;
    const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    const p = hit.point.clone().addScaledVector(normal, BLOCK / 2);
    // Snap sideways to a 1-stud grid; sit flush against the clicked face.
    for (const axis of ['x', 'y', 'z']) {
      if (Math.abs(normal[axis]) < 0.9) p[axis] = Math.round(p[axis]);
      else p[axis] = Math.round(p[axis] * 100) / 100;
    }
    const origin = this.player.avatar.root.position;
    if (p.distanceTo(origin) > 80 || Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) > 200) return null;
    const insideMe = !this.player.ragdoll && Math.abs(p.x - origin.x) < 1.95 && Math.abs(p.z - origin.z) < 1.95 &&
      p.y + 1 > origin.y + 0.1 && p.y - 1 < origin.y + 5.1;
    return insideMe ? null : p;
  }

  use() {
    if (!this.net || !this.active) return;
    if (this.active === 1) {
      const p = this.placement(this.pick());
      if (p) { this.net.send('build', { p: p.toArray(), color: this.blockColor }); this.effects.click(); }
    } else if (this.active === 2) {
      const hit = this.pick();
      const id = hit && hit.object.userData.blockId;
      if (id !== undefined && id !== null) { this.net.send('deleteBlock', id); this.effects.click(); }
    } else if (this.active === 3) {
      this.fire();
    }
  }

  fire() {
    if (this.cooldown > 0 || this.player.ragdoll) return;
    this.cooldown = COOLDOWN;
    const hit = this.pick();
    const target = hit ? hit.point : this.ray.ray.at(150, new THREE.Vector3());
    const start = this.player.avatar.root.position.clone();
    start.y += 4;
    const dir = target.clone().sub(start);
    const distance = dir.length();
    dir.normalize();
    start.addScaledVector(dir, 1.8);
    const velocity = dir.multiplyScalar(SPEED);
    velocity.y += 0.5 * GRAVITY * Math.min(distance / SPEED, 1.2); // lead for gravity
    this.player.yaw = Math.atan2(velocity.x, velocity.z);
    this.spawnProjectile(start.toArray(), velocity.toArray(), true);
    this.net.send('shoot', { p: start.toArray(), v: velocity.toArray() });
    this.effects.shoot();
  }

  spawnProjectile(p, v, own) {
    const mesh = new THREE.Mesh(this.ballGeometry, this.ballMaterial);
    mesh.castShadow = true;
    mesh.position.fromArray(p);
    this.scene.add(mesh);
    const body = new CANNON.Body({
      mass: 1.2, shape: new CANNON.Sphere(0.5), material: this.physics.materials.ball,
      collisionFilterGroup: GROUP.PROJECTILE,
      collisionFilterMask: own ? GROUP.WORLD | GROUP.PROP | GROUP.REMOTE : GROUP.WORLD,
    });
    body.position.set(...p);
    body.velocity.set(...v);
    if (own) {
      body.addEventListener('collide', (e) => {
        const prop = e.body.userData && e.body.userData.prop;
        if (prop) this.props.claim(prop.group);
      });
    }
    this.physics.world.addBody(body);
    this.projectiles.push({ mesh, body, own, life: 5, hit: false });
    if (this.projectiles.length > 60) this.destroy(0);
  }

  destroy(index) {
    const [p] = this.projectiles.splice(index, 1);
    this.scene.remove(p.mesh);
    this.physics.world.removeBody(p.body);
  }

  fixedUpdate(dt) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.life <= 0 || p.body.position.y < -40) { this.destroy(i); continue; }
      // Each client decides whether other people's shots hit its own character.
      if (p.own || p.hit || p.body.velocity.length() < 20) continue;
      if (this.touchesPlayer(p.body.position)) {
        p.hit = true;
        this.player.knock(p.body.velocity);
        this.effects.hit();
        p.body.velocity.scale(-0.2, p.body.velocity);
      }
    }
  }

  // Checks along the shot's path for this step so fast balls cannot skip past.
  touchesPlayer(pos) {
    const rag = this.player.ragdoll;
    const centres = rag ? Object.values(rag.bodies).map((b) => b.position)
      : [1, 2.6, 4.4].map((h) => ({ x: this.player.body.position.x, y: this.player.body.position.y + h, z: this.player.body.position.z }));
    return centres.some((c) => Math.hypot(pos.x - c.x, pos.y - c.y, pos.z - c.z) < 1.9);
  }

  render() {
    for (const p of this.projectiles) p.mesh.position.copy(p.body.position);
    const p = this.active === 1 ? this.placement(this.pick()) : null;
    this.preview.visible = !!p;
    if (p) { this.preview.position.copy(p); this.preview.material.color.set(this.blockColor); }
  }
}
