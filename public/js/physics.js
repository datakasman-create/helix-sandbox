import * as CANNON from 'cannon-es';

export const FIXED_DT = 1 / 60;
export const GRAVITY = 150; // studs per second squared: a snappy, Roblox-like jump arc

export const GROUP = { WORLD: 1, PLAYER: 2, PROP: 4, PROJECTILE: 8, RAGDOLL: 16, REMOTE: 32 };

export function createPhysics() {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -GRAVITY, 0) });
  world.broadphase = new CANNON.SAPBroadphase(world);
  world.allowSleep = true;
  world.solver.iterations = 14;

  const materials = {
    ground: new CANNON.Material('ground'),
    player: new CANNON.Material('player'),
    prop: new CANNON.Material('prop'),
    ball: new CANNON.Material('ball'),
  };
  const contact = (a, b, friction, restitution) =>
    world.addContactMaterial(new CANNON.ContactMaterial(materials[a], materials[b], { friction, restitution }));
  contact('ground', 'prop', 0.45, 0.05);
  contact('prop', 'prop', 0.45, 0.05);
  contact('ground', 'ball', 0.3, 0.82);
  contact('prop', 'ball', 0.3, 0.65);
  contact('ball', 'ball', 0.2, 0.85);
  contact('player', 'ground', 0, 0);   // no friction: the controller sets velocity
  contact('player', 'prop', 0.05, 0);
  contact('player', 'ball', 0.05, 0.4);

  return { world, materials };
}

const from = new CANNON.Vec3();
const to = new CANNON.Vec3();

// Returns the closest hit between two points, or null.
export function raycast(world, a, b, mask = GROUP.WORLD | GROUP.PROP) {
  from.set(a.x, a.y, a.z);
  to.set(b.x, b.y, b.z);
  const result = new CANNON.RaycastResult();
  world.raycastClosest(from, to, { collisionFilterMask: mask, skipBackfaces: true }, result);
  return result.hasHit ? result : null;
}
