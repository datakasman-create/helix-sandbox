import * as THREE from 'three';

// Draws text to a canvas and returns a camera-facing sprite (name tags, chat bubbles).
export function textSprite(text, { color = '#ffffff', background = null, maxWidth = 512 } = {}) {
  const size = 34;
  const font = `bold ${size}px Arial`;
  const canvas = document.createElement('canvas');
  let ctx = canvas.getContext('2d');
  ctx.font = font;

  const lines = [''];
  for (const word of text.split(/\s+/)) {
    const joined = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${word}` : word;
    if (ctx.measureText(joined).width <= maxWidth) { lines[lines.length - 1] = joined; continue; }
    if (lines[lines.length - 1]) lines.push('');
    for (const ch of word) {
      if (ctx.measureText(lines[lines.length - 1] + ch).width > maxWidth) lines.push('');
      lines[lines.length - 1] += ch;
    }
  }
  const textWidth = Math.max(...lines.map((l) => ctx.measureText(l).width));
  canvas.width = Math.ceil(textWidth) + 32;
  canvas.height = lines.length * (size + 6) + 20;

  ctx = canvas.getContext('2d'); // resizing resets state
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (background) {
    ctx.fillStyle = background;
    ctx.beginPath();
    ctx.roundRect(0, 0, canvas.width, canvas.height, 18);
    ctx.fill();
  }
  lines.forEach((line, i) => {
    const y = 10 + (size + 6) * (i + 0.5);
    if (!background) {
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#000000';
      ctx.strokeText(line, canvas.width / 2, y);
    }
    ctx.fillStyle = color;
    ctx.fillText(line, canvas.width / 2, y);
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  sprite.scale.set(canvas.width / 70, canvas.height / 70, 1);
  return sprite;
}
