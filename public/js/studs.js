import * as THREE from 'three';

let texture = null;

// One square bevelled stud per world unit, drawn in greyscale so any colour can tint it.
export function studTexture() {
  if (texture) return texture;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#dcdcdc';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#9c9c9c';            // drop shadow
  g.fillRect(18, 19, 32, 32);
  g.fillStyle = '#ffffff';            // lit top and left bevel
  g.fillRect(15, 15, 32, 32);
  g.fillStyle = '#b4b4b4';            // shaded bottom and right bevel
  g.beginPath();
  g.moveTo(47, 15); g.lineTo(47, 47); g.lineTo(15, 47); g.lineTo(20, 42); g.lineTo(42, 42); g.lineTo(42, 20);
  g.fill();
  g.fillStyle = '#e8e8e8';            // stud face
  g.fillRect(20, 20, 22, 22);
  texture = new THREE.CanvasTexture(c);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

// Box geometry whose UVs repeat once per stud on every face.
export function studBox(w, h, d) {
  const geometry = new THREE.BoxGeometry(w, h, d);
  const uv = geometry.attributes.uv;
  const faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  faces.forEach(([u, v], face) => {
    for (let i = face * 4; i < face * 4 + 4; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
  });
  return geometry;
}
