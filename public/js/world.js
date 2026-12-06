import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { GROUP } from './physics.js';
import { textSprite } from './sprites.js';
import { HALF, HEIGHT } from './collision.js';
import { studTexture, studBox } from './studs.js';
import { buildGround } from './maps/ground.js';

export class Level {
  constructor(scene, physics) {
    this.scene = scene;
    this.physics = physics;
    this.solids = [];      // meshes used for tool aiming and camera collision
    this.boxes = [];       // solid boxes characters collide with
    this.movers = [];
    this.discs = [];
    this.vanishing = [];
    this.balls = [];
    this.killBricks = [];
    this.stations = [];
    this.zones = [];
    this.tower = null;
    this.spawn = { x: 0, y: 1.2, z: 0 };
    buildGround(this);
  }

  addBox({ size, pos, color, kinematic = false, invisible = false, studs = true }) {
    const [w, h, d] = size;
    const mesh = new THREE.Mesh(
      studs ? studBox(w, h, d) : new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({ color, roughness: 0.8, map: studs ? studTexture() : null }),
    );
    mesh.position.fromArray(pos);
    mesh.castShadow = !invisible;
    mesh.receiveShadow = true;
    if (invisible) { mesh.material.transparent = true; mesh.material.opacity = 0; mesh.material.depthWrite = false; }
    this.scene.add(mesh);

    const body = new CANNON.Body({
      mass: 0,
      type: kinematic ? CANNON.Body.KINEMATIC : CANNON.Body.STATIC,
      material: this.physics.materials.ground,
      shape: new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)),
      collisionFilterGroup: GROUP.WORLD,
    });
    body.position.set(...pos);
    if (kinematic) body.allowSleep = false;
    this.physics.world.addBody(body);
    mesh.userData.body = body;
    this.solids.push(mesh);
    const box = { mesh, body, size };
    this.boxes.push(box);
    return box;
  }

  // Open lattice truss: visible beams plus one invisible climbable collider.
  addTruss(x, z, height, base = 0) {
    const box = this.addBox({ size: [2, height, 2], pos: [x, base + height / 2, z], color: 0xffffff, invisible: true, studs: false });
    box.truss = true;
    const material = new THREE.MeshStandardMaterial({ color: 0x4d5560, roughness: 0.6, metalness: 0.3 });
    const group = new THREE.Group();
    const beam = (w, h, d, px, py, pz, rz = 0, rx = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      m.position.set(px, py, pz);
      m.rotation.set(rx, 0, rz);
      m.castShadow = true;
      group.add(m);
    };
    for (const sx of [-0.85, 0.85]) for (const sz of [-0.85, 0.85]) beam(0.3, height, 0.3, sx, height / 2, sz);
    for (let y = 0; y <= height; y += 2) {
      for (const s of [-0.85, 0.85]) {
        beam(2, 0.25, 0.25, 0, Math.min(y, height - 0.15), s);
        beam(0.25, 0.25, 2, s, Math.min(y, height - 0.15), 0);
        if (y < height) {
          beam(0.18, 2.4, 0.18, 0, y + 1, s, Math.PI / 4);
          beam(0.18, 2.4, 0.18, s, y + 1, 0, 0, Math.PI / 4);
        }
      }
    }
    group.position.set(x, base, z);
    this.scene.add(group);
    return box;
  }

  addBaseplate(color, size = 256) {
    return this.addBox({ size: [size, 4, size], pos: [0, -2, 0], color });
  }

  addLabel(text, x, y, z) {
    const sprite = textSprite(text);
    sprite.position.set(x, y, z);
    this.scene.add(sprite);
  }

  addKill(size, pos) {
    const brick = this.addBox({ size, pos, color: 0xff2020 });
    brick.mesh.material.emissive.set(0x660000);
    this.killBricks.push(brick);
    return brick;
  }

  addMover(size, pos, axis, amplitude, speed, color, kill = false) {
    const box = this.addBox({ size, pos, color, kinematic: true });
    this.movers.push({ ...box, source: box, base: pos, axis, amplitude, speed });
    if (kill) { box.mesh.material.emissive.set(0x660000); this.killBricks.push(box); }
    return box;
  }

  // A pad that becomes your respawn point when you stand on it.
  addPad(pos, yaw = Math.PI, size = [6, 0.4, 6]) {
    const box = this.addBox({ size, pos, color: 0xa3a2a5 });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.3, 2, 32), new THREE.MeshBasicMaterial({ color: 0xa78bfa }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = size[1] / 2 + 0.02;
    box.mesh.add(ring);
    box.checkpoint = { x: pos[0], y: pos[1] + size[1] / 2 + 0.1, z: pos[2], yaw };
    return box;
  }

  // A wedge rising along `axis` towards `dir` (+1 or -1).
  addRamp(size, pos, axis, dir, color) {
    const [w, h, d] = size;
    const geometry = studBox(w, h, d);
    const position = geometry.attributes.position;
    const length = axis === 'x' ? w : d;
    for (let i = 0; i < position.count; i++) {
      if (position.getY(i) <= 0) continue;
      const along = axis === 'x' ? position.getX(i) : position.getZ(i);
      position.setY(i, -h / 2 + (0.5 + (dir * along) / length) * h);
    }
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.8, map: studTexture() }));
    mesh.position.fromArray(pos);
    mesh.castShadow = mesh.receiveShadow = true;
    this.scene.add(mesh);
    // Props and ragdolls use a thin tilted slab lying along the slope.
    const slope = Math.atan2(h, length);
    const body = new CANNON.Body({ mass: 0, material: this.physics.materials.ground, collisionFilterGroup: GROUP.WORLD });
    const thin = 0.2;
    body.addShape(new CANNON.Box(axis === 'x'
      ? new CANNON.Vec3(Math.hypot(h, length) / 2, thin, d / 2)
      : new CANNON.Vec3(w / 2, thin, Math.hypot(h, length) / 2)));
    body.position.set(pos[0], pos[1] - thin, pos[2]);
    if (axis === 'x') body.quaternion.setFromEuler(0, 0, dir * slope);
    else body.quaternion.setFromEuler(-dir * slope, 0, 0);
    this.physics.world.addBody(body);
    mesh.userData.body = body;
    this.solids.push(mesh);
    // Level collision reads the box centre, which is not where the tilted slab sits.
    const box = { mesh, body: { position: new CANNON.Vec3(...pos), velocity: new CANNON.Vec3() }, size, ramp: { axis, dir }, noClimb: true };
    this.boxes.push(box);
    return box;
  }

  // A low rotating platform that carries whoever stands on it.
  addDisc(pos, radius, height, spin, color) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 40),
      new THREE.MeshStandardMaterial({ color, map: studTexture() }));
    mesh.position.fromArray(pos);
    mesh.receiveShadow = true;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(radius * 1.8, 0.05, 0.6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    stripe.position.y = height / 2 + 0.03;
    mesh.add(stripe);
    this.scene.add(mesh);
    const body = new CANNON.Body({
      mass: 0, type: CANNON.Body.KINEMATIC, allowSleep: false, material: this.physics.materials.ground,
      shape: new CANNON.Cylinder(radius, radius, height, 24), collisionFilterGroup: GROUP.WORLD,
    });
    body.position.set(...pos);
    this.physics.world.addBody(body);
    mesh.userData.body = body;
    this.solids.push(mesh);
    const box = { mesh, body, size: [radius * 2, height, radius * 2], disc: radius, spin, noClimb: true };
    this.boxes.push(box);
    this.discs.push(box);
    return box;
  }

  // A platform that blinks out and back on a fixed cycle (same for every player).
  addVanishing(size, pos, color, period, on, offset) {
    const box = this.addBox({ size, pos, color });
    box.mesh.material.transparent = true;
    this.vanishing.push({ box, period, on, offset });
    return box;
  }

  // Swinging obstacle: a ball swinging along z that knocks players and props about.
  addWreckingBall(pivot, rope, radius = 2) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 24, 18),
      new THREE.MeshStandardMaterial({ color: 0x4c1d95, roughness: 0.4, metalness: 0.4 }));
    mesh.castShadow = true;
    const chain = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1, 0.3), new THREE.MeshStandardMaterial({ color: 0x777777 }));
    this.scene.add(mesh, chain);
    const body = new CANNON.Body({
      mass: 0, type: CANNON.Body.KINEMATIC, shape: new CANNON.Sphere(radius), allowSleep: false,
      collisionFilterGroup: GROUP.WORLD, collisionFilterMask: GROUP.PROP | GROUP.RAGDOLL | GROUP.PROJECTILE,
    });
    this.physics.world.addBody(body);
    this.balls.push({ mesh, chain, body, pivot, rope, radius });
    const [x, y, z] = pivot;
    for (const side of [-12, 12]) this.addBox({ size: [1, y, 1], pos: [x, y / 2, z + side], color: 0x635f62 });
    this.addBox({ size: [1, 1, 25], pos: [x, y + 0.5, z], color: 0x635f62 });
  }

  // Everything that moves depends only on server time, so all players see the same.
  step(time) {
    for (const m of this.movers) {
      const angle = time * m.speed;
      const p = [...m.base];
      p['xyz'.indexOf(m.axis)] += Math.sin(angle) * m.amplitude;
      m.body.position.set(p[0], p[1], p[2]);
      m.body.velocity.set(0, 0, 0);
      m.body.velocity[m.axis] = Math.cos(angle) * m.speed * m.amplitude;
      m.body.aabbNeedsUpdate = true;
    }
    for (const d of this.discs) d.body.quaternion.setFromEuler(0, (time * d.spin) % (Math.PI * 2), 0);
    for (const v of this.vanishing) {
      const phase = ((time + v.offset) / v.period) % 1;
      const solid = phase < v.on;
      v.box.disabled = !solid;
      v.box.body.collisionFilterMask = solid ? -1 : 0;
      v.box.mesh.visible = solid || phase > 0.95;      // brief ghost just before it returns
      v.box.mesh.material.opacity = solid ? (phase > v.on - 0.12 && Math.floor(phase * 40) % 2 ? 0.45 : 1) : 0.25;
    }
    for (const b of this.balls) {
      const swing = Math.sin(time * 1.5) * 0.9;
      const rate = Math.cos(time * 1.5) * 1.35;
      b.body.position.set(b.pivot[0], b.pivot[1] - Math.cos(swing) * b.rope, b.pivot[2] + Math.sin(swing) * b.rope);
      b.body.velocity.set(0, Math.sin(swing) * b.rope * rate, Math.cos(swing) * b.rope * rate);
      b.body.aabbNeedsUpdate = true;
      b.swing = swing;
    }
  }

  render() {
    for (const m of this.movers) m.mesh.position.copy(m.body.position);
    for (const d of this.discs) d.mesh.quaternion.copy(d.body.quaternion);
    for (const b of this.balls) {
      b.mesh.position.copy(b.body.position);
      b.chain.position.set(b.pivot[0], (b.pivot[1] + b.body.position.y) / 2, (b.pivot[2] + b.body.position.z) / 2);
      b.chain.scale.y = b.rope;
      b.chain.rotation.x = -(b.swing || 0);
    }
  }

  // Velocity of a swinging ball hitting a character standing at `feet`, or null.
  ballHit(feet) {
    for (const b of this.balls) {
      const c = b.body.position;
      const y = Math.max(feet.y, Math.min(c.y, feet.y + HEIGHT));
      if (Math.hypot(c.x - feet.x, c.y - y, c.z - feet.z) < b.radius + HALF && Math.abs(b.body.velocity.z) > 4) {
        return { x: 0, y: 60, z: b.body.velocity.z * 5 };
      }
    }
    return null;
  }

  // True if a point is within `margin` of an axis-aligned level box.
  static near(box, point, margin) {
    const c = box.body.position;
    const dx = Math.max(Math.abs(point.x - c.x) - box.size[0] / 2, 0);
    const dy = Math.max(Math.abs(point.y - c.y) - box.size[1] / 2, 0);
    const dz = Math.max(Math.abs(point.z - c.z) - box.size[2] / 2, 0);
    return dx * dx + dy * dy + dz * dz <= margin * margin;
  }

  // True if a character standing at `feet` is touching the box.
  static touching(box, feet, skin = 0.08) {
    const c = box.body.position;
    const [w, h, d] = box.size;
    return Math.abs(feet.x - c.x) <= w / 2 + HALF + skin &&
      Math.abs(feet.z - c.z) <= d / 2 + HALF + skin &&
      feet.y <= c.y + h / 2 + skin && feet.y + HEIGHT >= c.y - h / 2 - skin;
  }

  touchesKill(feet) {
    return this.killBricks.some((b) => Level.touching(b, feet));
  }

  inZone(feet) {
    return this.zones.find((z) => Math.abs(feet.x - z.x) < z.w / 2 && Math.abs(feet.z - z.z) < z.d / 2) || null;
  }
}
