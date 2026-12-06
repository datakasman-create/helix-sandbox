// Catalog items drawn in code: hats are small meshes, shirts, pants and faces are
// canvas textures. Everything is keyed by the ids in catalog.json.
import * as THREE from 'three';

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0, ...extra });
function part(geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}

// Hats sit on the head: the head mesh is centred, its top is at y = 0.6.
export const HATS = {
  'hat-cap'() {
    const g = new THREE.Group();
    g.add(part(new THREE.SphereGeometry(0.69, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x14c9a5), 0, 0.22, 0));
    g.add(part(new THREE.BoxGeometry(0.95, 0.07, 0.62), mat(0x0f8f78), 0, 0.26, 0.78));
    g.add(part(new THREE.CylinderGeometry(0.7, 0.7, 0.07, 24), mat(0xffc15e), 0, 0.23, 0));
    return g;
  },
  'hat-top'() {
    const g = new THREE.Group();
    g.add(part(new THREE.CylinderGeometry(0.48, 0.48, 0.9, 24), mat(0x15181c), 0, 1.05, 0));
    g.add(part(new THREE.CylinderGeometry(0.8, 0.8, 0.08, 28), mat(0x15181c), 0, 0.62, 0));
    g.add(part(new THREE.CylinderGeometry(0.495, 0.495, 0.16, 24), mat(0xffc15e), 0, 0.78, 0));
    return g;
  },
  'hat-wizard'() {
    const g = new THREE.Group();
    const cone = part(new THREE.ConeGeometry(0.6, 1.6, 24), mat(0x3a4bd8), 0, 1.4, 0);
    cone.rotation.z = -0.12;
    g.add(cone, part(new THREE.CylinderGeometry(0.98, 0.98, 0.06, 28), mat(0x2b37a6), 0, 0.62, 0));
    g.add(part(new THREE.CylinderGeometry(0.62, 0.62, 0.14, 24), mat(0xffc15e), 0, 0.72, 0));
    return g;
  },
  'hat-band'() {
    const ring = part(new THREE.TorusGeometry(0.66, 0.08, 10, 36), mat(0xe2463c), 0, 0.2, 0);
    ring.rotation.x = Math.PI / 2;
    const g = new THREE.Group();
    g.add(ring);
    return g;
  },
  'hat-crown'() {
    const g = new THREE.Group();
    const gold = mat(0xffc15e, { metalness: 0.7, roughness: 0.25, side: THREE.DoubleSide });
    g.add(part(new THREE.CylinderGeometry(0.5, 0.45, 0.4, 20, 1, true), gold, 0, 0.78, 0));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      g.add(part(new THREE.ConeGeometry(0.11, 0.38, 8), gold, Math.sin(a) * 0.46, 1.17, Math.cos(a) * 0.46));
    }
    return g;
  },
  'hat-horns'() {
    const g = new THREE.Group();
    for (const side of [-1, 1]) {
      const horn = part(new THREE.ConeGeometry(0.15, 0.8, 12), mat(0xefe6d0), side * 0.42, 0.85, 0);
      horn.rotation.z = -side * 0.5;
      g.add(horn);
    }
    return g;
  },
  'hat-halo'() {
    const halo = part(new THREE.TorusGeometry(0.55, 0.06, 10, 36), mat(0xffd66b, { emissive: 0xffb300, emissiveIntensity: 0.9 }), 0, 1.25, 0);
    halo.rotation.x = Math.PI / 2;
    const g = new THREE.Group();
    g.add(halo);
    return g;
  },
};

// ---------- canvas textures ----------
const cache = new Map();
function texture(key, size, draw) {
  if (cache.has(key)) return cache.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  cache.set(key, map);
  return map;
}

function helixMark(c, cx, cy, w, h, color1, color2) {
  const gradient = c.createLinearGradient(cx, cy - h / 2, cx, cy + h / 2);
  gradient.addColorStop(0, color1);
  gradient.addColorStop(1, color2);
  c.strokeStyle = gradient;
  c.lineWidth = w * 0.13;
  c.lineCap = 'round';
  for (const phase of [0, Math.PI]) {
    c.beginPath();
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const x = cx + Math.sin(t * Math.PI * 2 + phase) * w / 2;
      const y = cy - h / 2 + t * h;
      if (i) c.lineTo(x, y); else c.moveTo(x, y);
    }
    c.stroke();
  }
  c.lineWidth = w * 0.06;
  for (let i = 1; i < 8; i++) {
    const t = i / 8;
    const x = Math.sin(t * Math.PI * 2) * w / 2;
    c.beginPath();
    c.moveTo(cx - x, cy - h / 2 + t * h);
    c.lineTo(cx + x, cy - h / 2 + t * h);
    c.stroke();
  }
}

const SHIRTS = {
  'shirt-stripes': (c, s) => {
    c.fillStyle = '#f4f7f7'; c.fillRect(0, 0, s, s);
    c.fillStyle = '#14c9a5';
    for (let y = 20; y < s; y += 56) c.fillRect(0, y, s, 26);
  },
  'shirt-helix': (c, s) => {
    c.fillStyle = '#0d1b24'; c.fillRect(0, 0, s, s);
    helixMark(c, s / 2, s / 2, s * 0.4, s * 0.62, '#2ee6b8', '#ffc15e');
  },
  'shirt-circuit': (c, s) => {
    c.fillStyle = '#10202a'; c.fillRect(0, 0, s, s);
    c.strokeStyle = '#2ee6b8'; c.fillStyle = '#2ee6b8'; c.lineWidth = 5;
    for (const [x, y, x2, y2] of [[30, 40, 100, 40], [100, 40, 100, 110], [100, 110, 190, 110], [190, 110, 190, 60], [60, 180, 150, 180], [150, 180, 150, 225], [220, 160, 220, 235], [40, 120, 40, 200]]) {
      c.beginPath(); c.moveTo(x, y); c.lineTo(x2, y2); c.stroke();
      c.beginPath(); c.arc(x2, y2, 9, 0, Math.PI * 2); c.fill();
    }
  },
  'shirt-vest': (c, s) => {
    c.fillStyle = '#1c2630'; c.fillRect(0, 0, s, s);
    c.fillStyle = '#e2463c';
    c.beginPath(); c.moveTo(0, 0); c.lineTo(s * 0.38, 0); c.lineTo(s * 0.5, s * 0.42); c.lineTo(s * 0.4, s); c.lineTo(0, s); c.fill();
    c.beginPath(); c.moveTo(s, 0); c.lineTo(s * 0.62, 0); c.lineTo(s * 0.5, s * 0.42); c.lineTo(s * 0.6, s); c.lineTo(s, s); c.fill();
    c.fillStyle = '#fff'; c.fillRect(s * 0.47, 0, s * 0.06, s);
  },
};

const PANTS = {
  'pants-jeans': (c, s) => {
    c.fillStyle = '#2c5aa0'; c.fillRect(0, 0, s, s);
    c.strokeStyle = '#8fb4e8'; c.lineWidth = 4; c.setLineDash([14, 10]);
    c.strokeRect(10, 10, s - 20, s - 20);
    c.strokeRect(34, 30, 70, 60);
  },
  'pants-cargo': (c, s) => {
    c.fillStyle = '#7f7549'; c.fillRect(0, 0, s, s);
    c.fillStyle = '#6b6240'; c.fillRect(30, 90, s - 60, 90);
    c.fillStyle = '#4e4830'; c.fillRect(30, 90, s - 60, 14);
  },
  'pants-track': (c, s) => {
    c.fillStyle = '#12181e'; c.fillRect(0, 0, s, s);
    c.fillStyle = '#fff'; c.fillRect(s - 62, 0, 14, s); c.fillRect(s - 38, 0, 6, s);
  },
  'pants-gold': (c, s) => {
    c.fillStyle = '#18121f'; c.fillRect(0, 0, s, s);
    c.fillStyle = '#ffc15e'; c.fillRect(0, s - 36, s, 36); c.fillRect(s / 2 - 8, 0, 16, s - 36);
  },
};

export const slotTexture = (id, kind) => texture(`${kind}:${id}`, 256, (kind === 'shirt' ? SHIRTS : PANTS)[id]);
export const hasTexture = (id, kind) => !!(kind === 'shirt' ? SHIRTS : PANTS)[id];

// ---------- faces, drawn on a 256px square ----------
const INK = '#1b1b1b';
const eye = (c, x, y, r = 10) => { c.fillStyle = INK; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); };
const smile = (c, w = 44, y = 168) => {
  c.strokeStyle = INK; c.lineWidth = 9; c.lineCap = 'round';
  c.beginPath(); c.arc(128, y, w, 0.25 * Math.PI, 0.75 * Math.PI); c.stroke();
};
const FACES = {
  'face-cool': (c) => {
    c.fillStyle = '#0c0f12';
    for (const x of [58, 134]) { c.beginPath(); c.roundRect(x, 88, 66, 40, 12); c.fill(); }
    c.fillRect(120, 96, 16, 8);
    c.fillStyle = '#ffffff55'; c.fillRect(68, 96, 22, 6); c.fillRect(144, 96, 22, 6);
    smile(c, 36, 176);
  },
  'face-wink': (c) => {
    eye(c, 90, 112);
    c.strokeStyle = INK; c.lineWidth = 9; c.lineCap = 'round';
    c.beginPath(); c.moveTo(150, 116); c.lineTo(170, 104); c.lineTo(190, 116); c.stroke();
    smile(c);
  },
  'face-surprised': (c) => {
    eye(c, 90, 108, 13); eye(c, 166, 108, 13);
    c.fillStyle = INK; c.beginPath(); c.ellipse(128, 192, 16, 22, 0, 0, Math.PI * 2); c.fill();
  },
  'face-grin': (c) => {
    eye(c, 90, 108); eye(c, 166, 108);
    c.fillStyle = INK; c.beginPath(); c.arc(128, 150, 58, 0.05 * Math.PI, 0.95 * Math.PI); c.closePath(); c.fill();
    c.fillStyle = '#fff'; c.fillRect(86, 160, 84, 14);
  },
  'face-star': (c) => {
    for (const x of [90, 166]) {
      c.fillStyle = '#ffc15e'; c.strokeStyle = INK; c.lineWidth = 4; c.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 11 : 24;
        c[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r, 108 + Math.sin(a) * r);
      }
      c.closePath(); c.fill(); c.stroke();
    }
    smile(c);
  },
};

export const faceTexture = (id) => (FACES[id] ? texture(`face:${id}`, 256, FACES[id]) : null);
