import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { GROUP } from './physics.js';
import { RIG, PART_NAMES } from './rigSpec.js';

const MASS = { head: 0.8, torso: 2.4, armL: 0.8, armR: 0.8, legL: 1, legR: 1 };
const SWING = { head: 0.5, armL: 1.9, armR: 1.9, legL: 1.0, legR: 1.0 };

// Turns an avatar's six meshes into jointed rigid bodies.
export class Ragdoll {
  constructor(avatar, physics, velocity) {
    this.avatar = avatar;
    this.world = physics.world;
    this.bodies = {};
    this.constraints = [];

    avatar.root.updateMatrixWorld(true);
    const jointPositions = {};
    for (const name of PART_NAMES) jointPositions[name] = avatar.joints[name].getWorldPosition(new THREE.Vector3());
    avatar.detach();

    for (const name of PART_NAMES) {
      const mesh = avatar.parts[name];
      const { height, topW, bottomW, depth } = RIG[name].size;
      const half = new CANNON.Vec3(((topW + bottomW) / 4) * 0.92, (height / 2) * 0.95, (depth / 2) * 0.92);
      const body = new CANNON.Body({
        mass: MASS[name], shape: new CANNON.Box(half), material: physics.materials.prop,
        collisionFilterGroup: GROUP.RAGDOLL, collisionFilterMask: GROUP.WORLD | GROUP.PROP,
        linearDamping: 0.08, angularDamping: 0.45, allowSleep: false,
      });
      body.position.set(mesh.position.x, mesh.position.y, mesh.position.z);
      body.quaternion.set(mesh.quaternion.x, mesh.quaternion.y, mesh.quaternion.z, mesh.quaternion.w);
      body.velocity.set(velocity.x, velocity.y, velocity.z);
      body.angularVelocity.set((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2);
      this.world.addBody(body);
      this.bodies[name] = body;
    }

    const torso = this.bodies.torso;
    for (const name of PART_NAMES) {
      if (name === 'torso') continue;
      const body = this.bodies[name];
      const j = jointPositions[name];
      const point = new CANNON.Vec3(j.x, j.y, j.z);
      const axis = new CANNON.Vec3(body.position.x - j.x, body.position.y - j.y, body.position.z - j.z);
      axis.normalize();
      const constraint = new CANNON.ConeTwistConstraint(torso, body, {
        pivotA: torso.pointToLocalFrame(point, new CANNON.Vec3()),
        pivotB: body.pointToLocalFrame(point, new CANNON.Vec3()),
        axisA: torso.vectorToLocalFrame(axis, new CANNON.Vec3()),
        axisB: body.vectorToLocalFrame(axis, new CANNON.Vec3()),
        angle: SWING[name], twistAngle: 0.5, maxForce: 1e5,
        collideConnected: false,
      });
      this.world.addConstraint(constraint);
      this.constraints.push(constraint);
    }
  }

  push(impulse) {
    for (const body of Object.values(this.bodies)) {
      body.velocity.x += impulse.x;
      body.velocity.y += impulse.y;
      body.velocity.z += impulse.z;
    }
  }

  render() {
    for (const name of PART_NAMES) {
      this.avatar.parts[name].position.copy(this.bodies[name].position);
      this.avatar.parts[name].quaternion.copy(this.bodies[name].quaternion);
    }
  }

  serialize() {
    const round = (v) => Math.round(v * 1000) / 1000;
    return PART_NAMES.map((name) => {
      const { position: p, quaternion: q } = this.bodies[name];
      return [p.x, p.y, p.z, q.x, q.y, q.z, q.w].map(round);
    });
  }

  destroy() {
    this.constraints.forEach((c) => this.world.removeConstraint(c));
    Object.values(this.bodies).forEach((b) => this.world.removeBody(b));
  }
}
