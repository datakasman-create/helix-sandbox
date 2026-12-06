import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { GROUP } from './physics.js';
import { Avatar } from './avatar.js';
import { Animator } from './animator.js';
import { createPlayerBody } from './player.js';
import { PART_NAMES } from './rigSpec.js';
import { armClearance } from './collision.js';

const DELAY = 120; // ms of interpolation buffer

export class RemotePlayer {
  constructor(scene, physics, level, info) {
    this.physics = physics;
    this.level = level;
    this.avatar = new Avatar(scene, `#${info.number} ${info.name}`, info.colors);
    this.avatar.setLook(info.look);
    this.animator = new Animator(this.avatar);
    this.body = createPlayerBody({
      mass: 0, type: CANNON.Body.KINEMATIC, allowSleep: false, material: physics.materials.player,
      collisionFilterGroup: GROUP.REMOTE,
      collisionFilterMask: GROUP.PLAYER | GROUP.PROP | GROUP.PROJECTILE,
    });
    this.body.position.set(0, -100, 0);
    physics.world.addBody(this.body);
    this.buffer = [];
    this.avatar.root.visible = false;
    if (info.state) this.push(0, info.state);
  }

  push(t, state) {
    this.buffer.push({ t, ...state });
    if (this.buffer.length > 40) this.buffer.shift();
  }

  update(dt, serverNow) {
    const buf = this.buffer;
    if (!buf.length) return;
    const time = serverNow - DELAY;
    while (buf.length > 2 && buf[1].t <= time) buf.shift();
    const a = buf[0];
    const b = buf[1] || a;
    const k = b.t > a.t ? THREE.MathUtils.clamp((time - a.t) / (b.t - a.t), 0, 1) : 1;
    const current = k < 0.5 ? a : b;
    const position = new THREE.Vector3().fromArray(a.p).lerp(new THREE.Vector3().fromArray(b.p), k);
    this.avatar.root.visible = true;

    if (current.g) {
      this.avatar.detach();
      const from = a.g || b.g, to = b.g || a.g;
      PART_NAMES.forEach((name, i) => {
        const mesh = this.avatar.parts[name];
        mesh.position.fromArray(from[i]).lerp(new THREE.Vector3().fromArray(to[i]), k);
        mesh.quaternion.fromArray(from[i], 3).slerp(new THREE.Quaternion().fromArray(to[i], 3), k);
      });
      this.body.position.set(0, -100, 0);
      this.body.velocity.setZero();
    } else {
      // p is the torso while ragdolled and the feet otherwise: never blend the two.
      if (!a.g !== !b.g) position.fromArray(current.p);
      this.avatar.root.position.copy(position);
      if (current.a !== 'climb') {
        const offset = armClearance(position, b.r, this.level.boxes);
        this.avatar.root.position.x += offset.x;
        this.avatar.root.position.z += offset.z;
      }
      const turn = Math.atan2(Math.sin(b.r - a.r), Math.cos(b.r - a.r));
      this.avatar.root.rotation.y = a.r + turn * k;
      this.avatar.attach();
      this.animator.update(dt, current.a, current.c);
      const bp = this.body.position;
      if (position.distanceTo(bp) > 8) { bp.set(position.x, position.y, position.z); this.body.velocity.setZero(); }
      else this.body.velocity.set((position.x - bp.x) * 15, (position.y - bp.y) * 15, (position.z - bp.z) * 15);
    }
    this.body.aabbNeedsUpdate = true;
  }

  dispose() {
    this.physics.world.removeBody(this.body);
    this.avatar.dispose();
  }
}
