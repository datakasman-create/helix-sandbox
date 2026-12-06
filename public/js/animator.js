import { RIG, HIP_HEIGHT } from './rigSpec.js';

// Simple, clean procedural animation: limbs swing from the joints, the torso stays still.
const zeroPose = () => ({
  bob: 0, headX: 0, headY: 0,
  armLx: 0, armLz: 0, armLy: 0, armRx: 0, armRz: 0, armRy: 0,
  legLx: 0, legLz: 0, legLy: 0, legRx: 0, legRz: 0, legRy: 0,
});

export const EMOTES = ['dance', 'wave', 'point', 'cheer'];

export class Animator {
  constructor(avatar) {
    this.avatar = avatar;
    this.pose = zeroPose();
    this.time = 0;
    this.phase = 0;
    this.state = 'idle';
  }

  // climbSpeed: vertical speed while climbing, so the hands stop when the player stops.
  update(dt, state, climbSpeed = 0) {
    if (state !== this.state) {
      if (state === 'walk' || EMOTES.includes(state)) this.phase = 0;
      this.state = state;
    }
    this.time += dt;
    const t = zeroPose();

    if (state === 'walk') {
      this.phase += dt * 9.5;
      const s = Math.sin(this.phase);
      t.legLx = s * 0.85;
      t.legRx = -s * 0.85;
      t.armLx = -s * 0.85;
      t.armRx = s * 0.85;
    } else if (state === 'jump') {
      t.armLx = t.armRx = -3.05; // arms straight up
    } else if (state === 'fall') {
      t.armLx = t.armRx = -2.9;
      t.armLz = 0.18;
      t.armRz = -0.18;
      t.legLx = -0.12;
      t.legRx = 0.12;
    } else if (state === 'climb') {
      this.phase += dt * climbSpeed * 0.9;
      const s = Math.sin(this.phase);
      // Hand over hand: opposite arm and leg rise together. Limbs stay close to the body.
      t.armLx = -2.8 + s * 0.28;
      t.armRx = -2.8 - s * 0.28;
      t.armLy = s * 0.4;
      t.armRy = -s * 0.4;
      t.legLx = -0.15 + s * 0.1;
      t.legRx = -0.15 - s * 0.1;
      t.legLy = Math.max(0, -s) * 0.65;
      t.legRy = Math.max(0, s) * 0.65;
    } else if (state === 'dance') {
      this.phase += dt * 6;
      const s = Math.sin(this.phase);
      t.armLz = 1.6 + s * 0.9;
      t.armRz = -1.6 + s * 0.9;
      t.legLz = Math.max(0, s) * 0.35;
      t.legRz = Math.min(0, s) * 0.35;
      t.headY = s * 0.3;
      t.bob = Math.abs(Math.cos(this.phase)) * 0.2;
    } else if (state === 'wave') {
      this.phase += dt * 9;
      t.armRz = -2.6 + Math.sin(this.phase) * 0.4;
    } else if (state === 'point') {
      t.armRx = -1.57;
    } else if (state === 'cheer') {
      this.phase += dt * 9;
      t.armLx = t.armRx = -2.9;
      t.armLz = 0.35;
      t.armRz = -0.35;
      t.bob = Math.abs(Math.sin(this.phase * 0.5)) * 0.35;
    } else { // idle
      const breath = Math.sin(this.time * 2);
      t.bob = breath * 0.012;
      t.armLz = 0.035 + breath * 0.012;
      t.armRz = -t.armLz;
    }

    const blend = 1 - Math.exp(-15 * dt);
    const p = this.pose;
    for (const k in p) p[k] += (t[k] - p[k]) * blend;
    this.apply();
  }

  apply() {
    const p = this.pose;
    const { body, waist, joints } = this.avatar;
    body.position.y = HIP_HEIGHT + p.bob;
    waist.rotation.set(0, 0, 0);
    joints.head.rotation.set(p.headX, p.headY, 0);
    joints.armL.rotation.set(p.armLx, 0, p.armLz);
    joints.armR.rotation.set(p.armRx, 0, p.armRz);
    joints.armL.position.y = RIG.armL.joint[1] + p.armLy;
    joints.armR.position.y = RIG.armR.joint[1] + p.armRy;
    joints.legL.rotation.set(p.legLx, 0, p.legLz);
    joints.legR.rotation.set(p.legRx, 0, p.legRz);
    joints.legL.position.y = p.legLy - p.bob;
    joints.legR.position.y = p.legRy - p.bob;
  }
}
