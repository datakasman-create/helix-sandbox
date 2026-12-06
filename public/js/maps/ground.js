// The testing ground: spawn in the middle, glitch zone to the west (-X),
// obby tower to the east (+X). The horizon is deliberately left open.

export const OBBY = [ // [x, top height, z, width, depth]
  [28, 2.5, 0, 5, 5],
  [36, 4.5, 0, 5, 5],
  [44, 6.5, -3, 5, 5],
  [52, 8.5, 0, 5, 5],
  [66, 10, 0, 18, 6], // swinging obstacle
  [80, 12, 0, 5, 5],
  [86, 14.5, -6, 5, 5],
];
export const FINISH = [96, 16.5, -6, 8, 8];

function buildClimbing(level) {
  // Edge widths: 1.0 and 1.2 climb; 1.4 and 2.0 are solid walls.
  [1, 1.2, 1.4, 2].forEach((width, i) => {
    const x = -60 + i * 8;
    level.addBox({ size: [width, 12, 5], pos: [x, 6, -34], color: width <= 1.2 ? 0x4b974b : 0xc4281c });
    level.addLabel(`${width} wide`, x, 14, -32);
  });
  level.addTruss(-24, -34, 16);
  level.addBox({ size: [8, 1, 8], pos: [-24, 15.5, -39], color: 0x0d69ac });
  level.addLabel('Truss', -24, 19.5, -32);
  for (let i = 0; i < 12; i++) level.addBox({ size: [1, 1, 1], pos: [-70, 0.5 + i, -34], color: i % 2 ? 0xc4281c : 0xf2f3f3 });
  level.addBox({ size: [5, 1, 5], pos: [-70, 11.5, -37], color: 0x635f62 });
  level.addLabel('1-stud bricks', -70, 15, -32);
}

function buildWallHop(level) {
  for (let i = 0; i < 6; i++) {
    level.addBox({ size: [10, 3, 4], pos: [-48, 1.5 + i * 3, 36], color: i % 2 ? 0xda8541 : 0xa05f35 });
  }
  level.addLabel('Wall Hop', -48, 21, 34);
}

function buildClipping(level) {
  // Thin wall
  level.addBox({ size: [0.2, 8, 10], pos: [-62, 4, 6], color: 0x59d8ff });
  level.addLabel('Thin wall', -62, 10, 6);
  // Tight gaps: 2.2 fits, 1.8 does not
  for (const z of [-14, -8.8, 18, 22.8]) level.addBox({ size: [6, 7, 3], pos: [-78, 3.5, z], color: 0x6b327c });
  level.addLabel('gap 2.2', -75, 9, -11.4);
  level.addLabel('gap 1.8', -75, 9, 20.4);
  // Anchored blocks (the crates beside them can be pushed)
  [[-42, 1, 12], [-44, 2, 12], [-46, 3, 12]].forEach(([x, h, z]) => level.addBox({ size: [2, h * 2, 2], pos: [x, h, z], color: 0xa3a2a5 }));
  // Slopes
  level.addRamp([14, 5, 8], [-62, 2.5, 54], 'x', -1, 0x0d69ac);
  level.addBox({ size: [8, 5, 8], pos: [-73, 2.5, 54], color: 0x0d69ac });
  level.addRamp([6, 5, 8], [-48, 2.5, 66], 'z', 1, 0x4b974b);
  level.addBox({ size: [6, 5, 5], pos: [-48, 2.5, 72.5], color: 0x4b974b });
  level.addLabel('Slopes', -56, 10, 58);
  // Moving and rotating parts
  level.addDisc([-28, 0.3, 52], 7, 0.6, 0.8, 0xa78bfa);
  level.addMover([6, 0.5, 6], [-82, 2.9, 40], 'y', 2.5, 1.2, 0xda8541);
  level.addLabel('Moving parts', -28, 7, 52);
  level.addKill([4, 0.4, 4], [-20, 0.2, 16]);
  level.addLabel('Kill brick', -20, 5, 16);
}

function buildObby(level) {
  const start = level.addBox({ size: [6, 0.4, 6], pos: [20, 0.2, 0], color: 0xf2f3f3 });
  OBBY.forEach(([x, top, z, w, d], i) => level.addBox({ size: [w, 1, d], pos: [x, top - 0.5, z], color: i % 2 ? 0x6d28d9 : 0x0d69ac }));
  level.addWreckingBall([66, 23.5, 0], 11.5);
  const [x, top, z, w, d] = FINISH;
  level.addBox({ size: [4, top - 1, 4], pos: [x, (top - 1) / 2, z], color: 0x635f62 });
  const finish = level.addBox({ size: [w, 1, d], pos: [x, top - 0.5, z], color: 0xffd700 });
  level.tower = { start, finish };
  level.addLabel('Obby start: white pad', 20, 7, 0);
  level.addLabel('Finish', x, top + 8, z);
}

export function buildGround(level) {
  level.addBaseplate(0x57b557, 256);
  level.addPad([0, 0.2, 0]);
  level.addPad([-14, 0.2, 0], -Math.PI / 2);
  level.addPad([12, 0.2, 0], Math.PI / 2);

  buildClimbing(level);
  buildWallHop(level);
  buildClipping(level);
  buildObby(level);

  level.zones.push({ name: 'Glitch zone', x: -52, z: 14, w: 76, d: 124 });
  level.stations.push(
    { name: 'Spawn', x: 0, y: 0.6, z: 0, yaw: Math.PI },
    { name: 'Edges', x: -48, y: 0.1, z: -22, yaw: Math.PI },
    { name: 'Truss', x: -24, y: 0.1, z: -24, yaw: Math.PI },
    { name: 'Bricks', x: -70, y: 0.1, z: -24, yaw: Math.PI },
    { name: 'Wall Hop', x: -48, y: 0.1, z: 27, yaw: 0 },
    { name: 'Thin wall', x: -54, y: 0.1, z: 6, yaw: -Math.PI / 2 },
    { name: 'Gaps', x: -68, y: 0.1, z: -11.4, yaw: -Math.PI / 2 },
    { name: 'Slopes', x: -48, y: 0.1, z: 54, yaw: -Math.PI / 2 },
    { name: 'Moving', x: -28, y: 0.1, z: 40, yaw: 0 },
    { name: 'Obby', x: 14, y: 0.6, z: 0, yaw: Math.PI / 2 },
  );
}
