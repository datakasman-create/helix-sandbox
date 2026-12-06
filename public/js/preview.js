// Real 3D avatar previews for the portal (rotating figure) and catalog thumbnails.
import * as THREE from 'three';
import { Avatar } from './avatar.js';
import { Animator } from './animator.js';

function lights(scene) {
  scene.add(new THREE.HemisphereLight(0xcdeff0, 0x14232b, 1.0));
  const key = new THREE.DirectionalLight(0xfff1dc, 2.4);
  key.position.set(6, 10, 9);
  const rim = new THREE.DirectionalLight(0x35e8c0, 1.6);
  rim.position.set(-8, 5, -7);
  scene.add(key, rim);
}

export class AvatarView {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.scene = new THREE.Scene();
    lights(this.scene);
    this.camera = new THREE.PerspectiveCamera(28, 1, 1, 100);
    this.camera.position.set(0, 3.9, 19);
    this.camera.lookAt(0, 2.9, 0);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(3, 3.2, 0.22, 48), new THREE.MeshStandardMaterial({ color: 0x10242d, roughness: 0.4, metalness: 0.5 }));
    base.position.y = -0.11;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.05, 0.05, 8, 64), new THREE.MeshBasicMaterial({ color: 0x2ee6b8 }));
    ring.rotation.x = Math.PI / 2;
    this.scene.add(base, ring);
    this.avatar = new Avatar(this.scene, '', undefined);
    this.animator = new Animator(this.avatar);
    this.yaw = 0.5;
    this.dragging = false;
    this.time = 0;
    canvas.addEventListener('pointerdown', (e) => { this.dragging = true; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointerup', () => { this.dragging = false; });
    canvas.addEventListener('pointermove', (e) => { if (this.dragging) this.yaw += e.movementX * 0.012; });
  }

  set(colors, look) {
    this.avatar.setColors(colors);
    this.avatar.setLook(look);
  }

  update(dt) {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return; // hidden
    if (this.canvas.width !== Math.round(w * this.renderer.getPixelRatio())) {
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
    this.time += dt;
    if (!this.dragging) this.yaw += dt * 0.5;
    this.avatar.root.rotation.y = this.yaw;
    this.animator.update(dt, 'idle', 0);
    this.avatar.update(dt, this.camera);
    this.renderer.render(this.scene, this.camera);
  }
}

const NEUTRAL = { head: '#dfe7e9', torso: '#dfe7e9', arms: '#dfe7e9', legs: '#dfe7e9' };
const FRAMING = { // what the camera looks at for each kind of item
  hat: { y: 4.7, z: 8.5, fov: 28 },
  face: { y: 4.6, z: 6.2, fov: 28 },
  shirt: { y: 3.1, z: 11, fov: 28 },
  pants: { y: 1.3, z: 11, fov: 28 },
};

// Renders one catalog item on a plain mannequin and returns a PNG data URL.
export class Thumbnails {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
    this.renderer.setSize(176, 176, false);
    this.scene = new THREE.Scene();
    lights(this.scene);
    this.camera = new THREE.PerspectiveCamera(28, 1, 1, 100);
    this.avatar = new Avatar(this.scene, '', NEUTRAL);
    this.avatar.root.rotation.y = 0.35;
    this.cache = new Map();
  }

  get(item) {
    if (this.cache.has(item.id)) return this.cache.get(item.id);
    const frame = FRAMING[item.type];
    this.avatar.setLook({ [item.type]: item.id, face: item.type === 'face' ? item.id : 'face-classic' });
    this.camera.fov = frame.fov;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(0, frame.y + 0.5, frame.z * 1.7);
    this.camera.lookAt(0, frame.y, 0);
    this.renderer.render(this.scene, this.camera);
    const url = this.canvas.toDataURL('image/png');
    this.cache.set(item.id, url);
    return url;
  }
}
