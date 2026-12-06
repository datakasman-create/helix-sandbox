// Climb sensor and wall-hop sensor. Pure geometry on the level's axis-aligned boxes.
import { HALF } from './collision.js';

export const MAX_EDGE = 1.2; // faces this narrow (or narrower) can be climbed

function bounds(box) {
  const c = box.body.position;
  const [w, h, d] = box.size;
  return { x0: c.x - w / 2, x1: c.x + w / 2, y0: c.y - h / 2, y1: c.y + h / 2, z0: c.z - d / 2, z1: c.z + d / 2 };
}

// Total width of the flat surface that `box` belongs to at height y, so that two
// 1-stud bricks side by side count as one 2-stud wall.
export function surfaceWidth(box, boxes, axis, sign, y) {
  const other = axis === 'x' ? 'z' : 'x';
  const faceOf = (b) => (sign > 0 ? b[`${axis}0`] : b[`${axis}1`]);
  const own = bounds(box);
  const face = faceOf(own);
  const spans = [];
  for (const candidate of boxes) {
    if (candidate.disabled || candidate.noClimb) continue;
    const b = bounds(candidate);
    if (Math.abs(faceOf(b) - face) > 0.06 || y < b.y0 - 0.01 || y > b.y1 + 0.01) continue;
    spans.push([b[`${other}0`], b[`${other}1`]]);
  }
  let lo = own[`${other}0`];
  let hi = own[`${other}1`];
  for (let grew = true; grew;) {
    grew = false;
    for (const [a, z] of spans) {
      if (a <= hi + 0.05 && z >= lo - 0.05 && (a < lo - 0.001 || z > hi + 0.001)) {
        lo = Math.min(lo, a);
        hi = Math.max(hi, z);
        grew = true;
      }
    }
  }
  return hi - lo;
}

// Looks for something climbable directly in front of the character.
// Starting needs contact at torso height; while climbing the legs count too, so
// the character can reach the very top.
export function senseClimb(p, yaw, boxes, climbing = false) {
  const f = { x: Math.sin(yaw), z: Math.cos(yaw) };
  const axis = Math.abs(f.x) > Math.abs(f.z) ? 'x' : 'z';
  const other = axis === 'x' ? 'z' : 'x';
  const sign = Math.sign(f[axis]);
  const result = { hit: null, width: null }; // width is reported for the debug panel
  if (Math.abs(f[axis]) < 0.7) return result;
  const low = climbing ? 0.2 : 2.0;
  for (const box of boxes) {
    if (box.disabled || box.noClimb) continue;
    const b = bounds(box);
    const face = sign > 0 ? b[`${axis}0`] : b[`${axis}1`];
    const gap = (face - (p[axis] + sign * HALF)) * sign;
    if (gap < -0.15 || gap > 0.45) continue;
    const reach = box.truss ? 0.9 : 0.6;
    if (b[`${other}1`] <= p[other] - reach || b[`${other}0`] >= p[other] + reach) continue;
    for (let h = 4.0; h >= low - 0.001; h -= 0.2) {
      const y = p.y + h;
      if (y < b.y0 || y > b.y1) continue;
      const width = box.truss ? b[`${other}1`] - b[`${other}0`] : surfaceWidth(box, boxes, axis, sign, y);
      if (!box.truss && width > MAX_EDGE + 0.001) { result.width = width; continue; }
      const hit = {
        box, axis, other, sign, face, width, type: box.truss ? 'truss' : 'edge',
        normal: { x: axis === 'x' ? -sign : 0, z: axis === 'z' ? -sign : 0 },
        centre: (b[`${other}0`] + b[`${other}1`]) / 2,
        depth: b[`${axis}1`] - b[`${axis}0`],
        top: b.y1,
      };
      if (hit.type === 'truss') return { hit, width };
      result.hit = hit;
      result.width = width;
      break;
    }
  }
  return result;
}

// Where the character stands after climbing over the top of `hit`.
export function mantleTarget(p, hit) {
  const target = { x: p.x, y: hit.top, z: p.z };
  target[hit.axis] = hit.face + hit.sign * Math.min(1.1, Math.max(hit.depth / 2, 0.5));
  target[hit.other] = hit.centre;
  return target;
}

// Wall hop: a seam (the top of a brick) level with the feet, touching the side of the character.
export function senseSeam(p, boxes) {
  for (const box of boxes) {
    if (box.disabled || box.noClimb) continue;
    const b = bounds(box);
    if (b.y1 < p.y - 0.35 || b.y1 > p.y + 0.35) continue;
    const gx = Math.max(b.x0 - (p.x + HALF), p.x - HALF - b.x1);
    const gz = Math.max(b.z0 - (p.z + HALF), p.z - HALF - b.z1);
    const gap = Math.max(gx, gz);
    if (gap >= -0.02 && gap <= 0.2 && Math.min(gx, gz) < 0) return box;
  }
  return null;
}
