// Solid collision between a character and the level's axis-aligned boxes.
// The character is an upright box: flat bottom, so ledges and block edges behave.

export const HALF = 1.0;    // half width: torso and legs never enter walls
export const HEIGHT = 5.2;  // feet to top of head
const STEP = 0.7;           // ledges this low are stepped onto automatically
const EPS = 0.001;

// A box's extents as seen by a character at p. Ramps have a top that depends on
// where the character stands: its flat bottom rests on the uphill edge.
function bounds(box, p) {
  const c = box.body.position;
  const [w, h, d] = box.size;
  const b = {
    x0: c.x - w / 2, x1: c.x + w / 2,
    y0: c.y - h / 2, y1: c.y + h / 2,
    z0: c.z - d / 2, z1: c.z + d / 2,
  };
  if (box.ramp && p) {
    const { axis, dir } = box.ramp;
    let t = (p[axis] + dir * HALF - b[`${axis}0`]) / (b[`${axis}1`] - b[`${axis}0`]);
    t = Math.max(0, Math.min(1, t));
    b.y1 = b.y0 + (dir > 0 ? t : 1 - t) * h;
  }
  return b;
}

function overlaps(p, b, half = HALF, height = HEIGHT) {
  return p.x + half > b.x0 + EPS && p.x - half < b.x1 - EPS &&
    p.y + height > b.y0 + EPS && p.y < b.y1 - EPS &&
    p.z + half > b.z0 + EPS && p.z - half < b.z1 - EPS;
}

function hits(p, box) {
  if (!overlaps(p, bounds(box, p))) return false;
  if (!box.disc) return true;
  const centre = box.body.position;
  const dx = Math.max(Math.abs(centre.x - p.x) - HALF, 0);
  const dz = Math.max(Math.abs(centre.z - p.z) - HALF, 0);
  return Math.hypot(dx, dz) < box.disc;
}

const firstHit = (p, boxes) => boxes.find((box) => !box.disabled && hits(p, box));

// True if a character can stand at p without being inside anything.
export const isFree = (p, boxes) => !firstHit(p, boxes);

// Pushes a character out of anything that moved into it (moving parts, new blocks).
function depenetrate(p, boxes) {
  let floor = null;
  for (const box of boxes) {
    if (box.disabled || !hits(p, box)) continue;
    const b = bounds(box, p);
    const exits = [
      ['y', b.y1 - p.y],
      ['y', b.y0 - HEIGHT - p.y],
      ['x', b.x1 + HALF - p.x],
      ['x', b.x0 - HALF - p.x],
      ['z', b.z1 + HALF - p.z],
      ['z', b.z0 - HALF - p.z],
    ];
    let best = exits[0][1] <= STEP ? exits[0] : null;
    if (!best) best = exits.reduce((a, c) => (Math.abs(c[1]) < Math.abs(a[1]) ? c : a));
    p[best[0]] += best[1];
    if (best[0] === 'y' && best[1] > 0) floor = box;
  }
  return floor;
}

// Moves from `start` towards `target`, one axis at a time. Returns the final
// position, the box being stood on, and which axes were blocked.
export function resolve(start, target, boxes) {
  const p = { x: start.x, y: start.y, z: start.z };
  let floor = depenetrate(p, boxes);
  const delta = { x: target.x - start.x, y: target.y - start.y, z: target.z - start.z };
  const blocked = { x: false, y: false, z: false };

  // Sub-steps stop fast movement from passing through thin parts.
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(delta.x), Math.abs(delta.y), Math.abs(delta.z)) / 0.4));
  for (let i = 0; i < steps; i++) {
    if (!blocked.y) {
      p.y += delta.y / steps;
      let box;
      while ((box = firstHit(p, boxes))) {
        const b = bounds(box, p);
        if (delta.y <= 0) { p.y = b.y1; floor = box; } else p.y = b.y0 - HEIGHT;
        blocked.y = true;
        if (delta.y > 0) break;
      }
    }
    for (const axis of ['x', 'z']) {
      if (blocked[axis]) continue;
      const before = p[axis];
      p[axis] += delta[axis] / steps;
      const box = firstHit(p, boxes);
      if (!box) continue;
      const b = bounds(box, p);
      const rise = b.y1 - p.y;
      if (rise <= STEP && !firstHit({ ...p, y: b.y1 }, boxes)) {
        p.y = b.y1;
        floor = box;
        continue;
      }
      const face = delta[axis] > 0 ? b[`${axis}0`] - HALF : b[`${axis}1`] + HALF;
      p[axis] = face;
      if (firstHit(p, boxes)) p[axis] = before;
      blocked[axis] = true;
    }
  }
  return { position: p, floor, blocked };
}

// The arms are wider than the collider. Returns a small visual sideways offset
// that keeps them from poking into a wall beside the character.
export function armClearance(p, yaw, boxes) {
  const rx = Math.cos(yaw), rz = -Math.sin(yaw);
  const inside = (x, z) => boxes.some((box) => {
    if (box.disabled || box.ramp || box.disc) return false;
    const b = bounds(box);
    return x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && p.y + 3.7 > b.y0 && p.y + 2.1 < b.y1;
  });
  const out = { x: 0, z: 0 };
  for (const side of [-1, 1]) {
    let reach = 1.9;
    while (reach > HALF && inside(p.x + rx * side * reach, p.z + rz * side * reach)) reach -= 0.05;
    out.x -= rx * side * (1.9 - reach);
    out.z -= rz * side * (1.9 - reach);
  }
  return out;
}
