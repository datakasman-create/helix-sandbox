import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RIG, PART_NAMES, HIP_HEIGHT, DEFAULT_COLORS, FACE } from './rigSpec.js';
import { textSprite } from './sprites.js';

const geometryCache = new Map();
const RECOVER_TIME = 0.45;

// Side profile of the head: a cylinder with rounded top and bottom edges.
function headProfile(radius, height, bevel) {
  const points = [new THREE.Vector2(0, -height / 2)];
  for (const end of [-1, 1]) {
    for (let i = 0; i <= 8; i++) {
      const angle = ((end < 0 ? i : 8 - i) / 8) * (Math.PI / 2);
      points.push(new THREE.Vector2(
        radius - bevel + Math.sin(angle) * bevel,
        end * (height / 2 - bevel + Math.cos(angle) * bevel),
      ));
    }
  }
  points.push(new THREE.Vector2(0, height / 2));
  return points;
}

let faceAssets = null;

// A curved strip wrapped around the front of the head, with the face projected flat onto it.
function createFace() {
  if (!faceAssets) {
    const { height, topW, radius } = RIG.head.size;
    const geometry = new THREE.LatheGeometry(headProfile(topW / 2 + 0.006, height + 0.012, radius), 24, -1.2, 2.4);
    const pos = geometry.attributes.position;
    const uv = geometry.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, pos.getX(i) / FACE.width + 0.5, (pos.getY(i) - FACE.y) / FACE.height + 0.5);
    }
    const texture = new THREE.TextureLoader().load(FACE.image);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    const material = new THREE.MeshStandardMaterial({
      map: texture, transparent: true, depthWrite: false, roughness: 0.8,
      polygonOffset: true, polygonOffsetFactor: -2,
    });
    faceAssets = { geometry, material };
  }
  return new THREE.Mesh(faceAssets.geometry, faceAssets.material);
}

function partGeometry(name) {
  if (geometryCache.has(name)) return geometryCache.get(name);
  if (name === 'head') {
    const { height, topW, radius } = RIG.head.size;
    const head = new THREE.LatheGeometry(headProfile(topW / 2, height, radius), 40);
    geometryCache.set(name, head);
    return head;
  }
  const { height, topW, bottomW, depth, radius, lean } = RIG[name].size;
  const baseW = Math.max(topW, bottomW);
  const geo = new RoundedBoxGeometry(baseW, height, depth, 3, radius);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getY(i) / height + 0.5; // 0 = bottom, 1 = top
    const width = bottomW + (topW - bottomW) * t;
    pos.setX(i, pos.getX(i) * (width / baseW) + lean * (0.5 - t));
  }
  pos.needsUpdate = true;
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  geometryCache.set(name, geo);
  return geo;
}

export class Avatar {
  constructor(scene, name = '', colors = DEFAULT_COLORS) {
    this.scene = scene;
    this.root = new THREE.Group();   // feet position and facing
    this.body = new THREE.Group();   // hips: bobbing
    this.waist = new THREE.Group();  // torso lean: carries torso, head, arms
    this.body.position.y = HIP_HEIGHT;
    this.body.add(this.waist);
    this.root.add(this.body);
    scene.add(this.root);

    this.joints = {};
    this.parts = {};
    this.materials = {};
    for (const part of PART_NAMES) {
      const spec = RIG[part];
      this.materials[spec.colorKey] ||= new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0 });
      const joint = new THREE.Group();
      joint.position.fromArray(spec.joint);
      const mesh = new THREE.Mesh(partGeometry(part), this.materials[spec.colorKey]);
      mesh.position.fromArray(spec.offset);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (part === 'head') mesh.add(createFace());
      joint.add(mesh);
      this[spec.parent].add(joint);
      this.joints[part] = joint;
      this.parts[part] = mesh;
    }

    this.detached = false;
    this.recover = null;
    this.firstPerson = false;
    this.nameTag = null;
    this.bubble = null;
    this.bubbleTime = 0;
    this.setName(name);
    this.setColors(colors);
  }

  setColors(colors) {
    this.colors = { ...DEFAULT_COLORS, ...colors };
    for (const [k, material] of Object.entries(this.materials)) material.color.set(this.colors[k]);
  }

  setName(name) {
    this.disposeSprite('nameTag');
    if (!name) return;
    this.nameTag = textSprite(name, { background: null });
    this.scene.add(this.nameTag);
  }

  say(text) {
    this.disposeSprite('bubble');
    this.bubble = textSprite(text, { background: '#ffffff', color: '#111111', maxWidth: 420 });
    this.bubbleTime = 6;
    this.scene.add(this.bubble);
  }

  disposeSprite(field) {
    const sprite = this[field];
    if (!sprite) return;
    this.scene.remove(sprite);
    sprite.material.map.dispose();
    sprite.material.dispose();
    this[field] = null;
  }

  // Moves the six meshes into world space so ragdoll physics can drive them.
  detach() {
    if (this.detached) return;
    if (this.recover) this.finishRecover();
    this.root.scale.set(1, 1, 1);
    this.root.updateMatrixWorld(true);
    for (const mesh of Object.values(this.parts)) this.scene.attach(mesh);
    this.detached = true;
  }

  // Puts the meshes back on their joints and blends smoothly to the rig pose.
  attach() {
    if (!this.detached) return;
    this.root.scale.set(1, 1, 1);
    this.root.updateMatrixWorld(true);
    const from = {};
    for (const [name, mesh] of Object.entries(this.parts)) {
      this.joints[name].attach(mesh);
      from[name] = { p: mesh.position.clone(), q: mesh.quaternion.clone() };
    }
    this.detached = false;
    this.recover = { t: 0, from };
  }

  finishRecover() {
    for (const [name, mesh] of Object.entries(this.parts)) {
      mesh.position.fromArray(RIG[name].offset);
      mesh.quaternion.identity();
      mesh.scale.set(1, 1, 1);
    }
    this.recover = null;
  }

  focus(target) {
    if (this.detached) return target.copy(this.parts.torso.position);
    return target.copy(this.root.position).setY(this.root.position.y + 3.5);
  }

  setFirstPerson(on) {
    this.firstPerson = on;
  }

  update(dt, camera) {
    if (this.recover) {
      this.recover.t += dt / RECOVER_TIME;
      const k = Math.min(1, this.recover.t);
      const ease = k * k * (3 - 2 * k);
      const rest = new THREE.Vector3();
      const identity = new THREE.Quaternion();
      for (const [name, mesh] of Object.entries(this.parts)) {
        const from = this.recover.from[name];
        rest.fromArray(RIG[name].offset);
        mesh.position.lerpVectors(from.p, rest, ease);
        mesh.quaternion.slerpQuaternions(from.q, identity, ease);
        mesh.scale.lerp(new THREE.Vector3(1, 1, 1), ease);
      }
      if (k >= 1) this.finishRecover();
    }

    const hidden = this.firstPerson && !this.detached;
    for (const mesh of Object.values(this.parts)) mesh.visible = !hidden;

    const head = new THREE.Vector3();
    this.parts.head.getWorldPosition(head);
    if (this.nameTag) {
      this.nameTag.position.copy(head).y += 1.2;
      this.nameTag.visible = !this.firstPerson && camera.position.distanceTo(head) < 120;
    }
    if (this.bubble) {
      this.bubbleTime -= dt;
      this.bubble.position.copy(head).y += 1.9 + this.bubble.scale.y / 2;
      this.bubble.visible = !this.firstPerson;
      if (this.bubbleTime <= 0) this.disposeSprite('bubble');
    }
  }

  dispose() {
    this.disposeSprite('nameTag');
    this.disposeSprite('bubble');
    for (const mesh of Object.values(this.parts)) mesh.removeFromParent();
    this.scene.remove(this.root);
    for (const material of Object.values(this.materials)) material.dispose();
  }
}
