// The Helix testing ground. Everything radiates from the spawn plaza at the origin:
//   west  (-X)  Clip Lab, Wall Hop, Physics Lab
//   north-west  Climb Lab
//   east  (+X)  Obby tower
// The horizon is left open on purpose.

export const OBBY = [ // [x, top height, z, width, depth, vanishes?]
  [34, 2.5, -2, 5, 5],
  [43, 4.5, -6, 5, 5],
  [52, 6.5, 0, 5, 5],
  [61, 8.5, 6, 5, 5, true],
  [70, 10.5, 0, 5, 5, true],
  [84, 12, 0, 16, 6], // swinging obstacle
  [98, 14, 0, 5, 5],
  [104, 16, -6, 5, 5],
];
export const FINISH = [112, 18, -6, 8, 8];

const STONE = 0x56666e;

function floor(level, x, z, w, d) {
  level.addBox({ size: [w, 0.2, d], pos: [x, 0.1, z], color: STONE });
}

function buildHub(level) {
  floor(level, 0, 0, 34, 20);
  level.addPad([0, 0.2, 0], Math.PI);
  level.addPad([-14, 0.2, 0], -Math.PI / 2);
  level.addPad([12, 0.2, 0], Math.PI / 2);
  level.addLabel('HELIX TESTING GROUND', 0, 9, -8);
  level.addLabel('West: labs', -26, 5, 0);
  level.addLabel('East: obby', 24, 5, 6);
}

function buildClimbLab(level) {
  floor(level, -60, -44, 70, 44);
  level.addPad([-60, 0.2, -30], Math.PI);
  // Edge widths: 1.0 and 1.2 climb; 1.4 and 2.0 are solid walls.
  [1, 1.2, 1.4, 2].forEach((width, i) => {
    const x = -90 + i * 8;
    level.addBox({ size: [width, 12, 5], pos: [x, 6, -44], color: width <= 1.2 ? 0x2ee6b8 : 0xe2463c });
    level.addLabel(`${width} wide`, x, 14, -41);
  });
  level.addTruss(-52, -44, 16);
  level.addBox({ size: [8, 1, 8], pos: [-52, 15.5, -50], color: 0x3da9ff });
  level.addLabel('Truss', -52, 19.5, -41);
  for (let i = 0; i < 12; i++) level.addBox({ size: [1, 1, 1], pos: [-40, 0.5 + i, -44], color: i % 2 ? 0xe2463c : 0xf2f3f3 });
  level.addBox({ size: [5, 1, 5], pos: [-40, 11.5, -47], color: 0x635f62 });
  level.addLabel('1-stud bricks', -40, 15, -41);
  // Truss to truss: climb, step across the platform, climb again.
  level.addTruss(-30, -44, 8);
  level.addBox({ size: [6, 1, 6], pos: [-30, 7.5, -48], color: 0xffc15e });
  level.addTruss(-30, -53, 8, 8);
  level.addLabel('Truss chain', -30, 19, -41);
}

function buildWallHop(level) {
  floor(level, -48, 36, 20, 14);
  level.addPad([-60, 0.2, 26], 0);
  for (let i = 0; i < 6; i++) {
    level.addBox({ size: [10, 3, 4], pos: [-48, 1.5 + i * 3, 36], color: i % 2 ? 0xda8541 : 0xa05f35 });
  }
  level.addLabel('Wall Hop', -48, 21, 34);
}

function buildClipLab(level) {
  floor(level, -86, 15, 46, 84);
  level.addPad([-106, 0.2, 0], Math.PI / 2);
  // Thin walls
  level.addBox({ size: [0.2, 8, 10], pos: [-70, 4, -20], color: 0x59d8ff });
  level.addBox({ size: [0.05, 8, 10], pos: [-70, 4, -8], color: 0xffffff });
  level.addLabel('Thin walls 0.2 / 0.05', -70, 10, -14);
  // Gaps: 2.2 fits through, 1.8 does not
  for (const z of [-24, -18.8, -12, -7.2]) level.addBox({ size: [6, 7, 3], pos: [-86, 3.5, z], color: 0x6b327c });
  level.addLabel('gap 2.2', -86, 9, -21.4);
  level.addLabel('gap 1.8', -86, 9, -9.6);
  // Corner pocket
  level.addBox({ size: [10, 10, 1], pos: [-100, 5, -24.5], color: 0x4b974b });
  level.addBox({ size: [1, 10, 10], pos: [-105.5, 5, -19.5], color: 0x4b974b });
  level.addLabel('Corner pocket', -100, 11, -19);
  // Low tunnels: 5.3 of headroom clears a 5.2 tall character, 5.1 does not
  for (const [z, clearance] of [[8, 5.3], [21, 5.1]]) {
    const roof = 0.2 + clearance; // measured from the paved floor
    level.addBox({ size: [8, 1, 6], pos: [-96, roof + 0.5, z], color: 0xa3a2a5 });
    for (const side of [-1, 1]) level.addBox({ size: [8, roof + 1, 1], pos: [-96, (roof + 1) / 2, z + side * 3.5], color: 0x7d8a90 });
    level.addLabel(`tunnel ${clearance}`, -96, clearance + 3, z);
  }
  // Ceiling to bump your head on
  level.addBox({ size: [10, 1, 10], pos: [-78, 8, 30], color: 0xa3a2a5 });
  level.addLabel('Head bump', -78, 11, 30);
  // Squisher: a moving wall closes the gap to a fixed wall
  level.addBox({ size: [1, 8, 8], pos: [-70, 4, 40], color: 0x7d8a90 });
  level.addMover([1, 8, 8], [-82, 4, 40], 'x', 9.5, 0.8, 0xe2463c);
  level.addLabel('Squisher', -76, 10, 40);
  // Steps: the floor is 0.2 high and a rise of 0.7 is walked up, so 0.4 and 0.8 are walked up and taller ones need a jump
  [0.4, 0.8, 1, 1.4, 2].forEach((h, i) => {
    level.addBox({ size: [6, h, 6], pos: [-104 + i * 8, h / 2, 50], color: 0xffc15e });
    level.addLabel(`${h}`, -104 + i * 8, h + 2.5, 50);
  });
  level.addLabel('Step heights', -88, 6, 47);
  // Anchored columns of different heights
  [2, 4, 6].forEach((h, i) => level.addBox({ size: [2, h, 2], pos: [-104, h / 2, 34 + i * 4], color: 0x635f62 }));
  level.addLabel('Anchored blocks', -104, 9, 38);
}

function buildPhysicsLab(level) {
  floor(level, -26, 48, 46, 60);
  level.addPad([-36, 0.2, 20], 0);
  // Slopes
  level.addRamp([14, 5, 8], [-40, 2.5, 28], 'x', -1, 0x3da9ff);
  level.addBox({ size: [8, 5, 8], pos: [-51, 2.5, 28], color: 0x3da9ff });
  level.addRamp([6, 5, 8], [-26, 2.5, 28], 'x', 1, 0x2ee6b8);
  level.addBox({ size: [6, 5, 8], pos: [-20, 2.5, 28], color: 0x2ee6b8 });
  level.addRamp([8, 3, 12], [-8, 1.5, 34], 'z', 1, 0xffc15e);
  level.addBox({ size: [8, 3, 6], pos: [-8, 1.5, 43], color: 0xffc15e });
  level.addLabel('Slopes', -30, 9, 24);
  // Moving and spinning parts
  level.addDisc([-26, 0.3, 50], 7, 0.6, 0.8, 0x3da9ff);
  level.addMover([6, 0.5, 6], [-44, 2.9, 50], 'y', 2.5, 1.2, 0xda8541);
  level.addMover([6, 0.6, 6], [-26, 0.3, 66], 'x', 8, 0.9, 0xffc15e);
  level.addLabel('Spinner / lift / slider', -30, 7, 56);
  // Kill bricks
  [-30, -24, -18].forEach((x) => level.addKill([4, 0.4, 4], [x, 0.2, 74]));
  level.addLabel('Kill bricks', -24, 5, 74);
  level.addLabel('Crates and seesaw', -28, 5, 60);
}

function buildObby(level) {
  const start = level.addBox({ size: [6, 0.4, 6], pos: [24, 0.2, 0], color: 0xf2f3f3 });
  level.addLabel('Obby start: white pad', 24, 7, 0);
  OBBY.forEach(([x, top, z, w, d, vanishes], i) => {
    const color = i % 2 ? 0x2ee6b8 : 0x3da9ff;
    if (vanishes) level.addVanishing([w, 1, d], [x, top - 0.5, z], 0xe2463c, 4, 0.65, i === 3 ? 0 : 1.3);
    else level.addBox({ size: [w, 1, d], pos: [x, top - 0.5, z], color });
  });
  level.addLabel('Vanishing', 65, 13, 3);
  level.addWreckingBall([84, 25.5, 0], 11.5);
  const [x, top, z, w, d] = FINISH;
  level.addBox({ size: [4, top - 1, 4], pos: [x, (top - 1) / 2, z], color: 0x635f62 });
  const finish = level.addBox({ size: [w, 1, d], pos: [x, top - 0.5, z], color: 0xffc15e });
  level.tower = { start, finish };
  level.addLabel('Finish', x, top + 8, z);
}

export function buildGround(level) {
  level.addBaseplate(0x57b557, 256);
  buildHub(level);
  buildClimbLab(level);
  buildWallHop(level);
  buildClipLab(level);
  buildPhysicsLab(level);
  buildObby(level);

  level.zones.push(
    { name: 'Wall hop', x: -48, z: 36, w: 28, d: 22 },
    { name: 'Climb Lab', x: -60, z: -44, w: 74, d: 48 },
    { name: 'Clip Lab', x: -86, z: 15, w: 50, d: 88 },
  );
  level.stations.push(
    { name: 'Spawn', x: 0, y: 0.6, z: 0, yaw: Math.PI },
    { name: 'Edges', x: -78, y: 0.3, z: -34, yaw: Math.PI },
    { name: 'Truss', x: -52, y: 0.3, z: -34, yaw: Math.PI },
    { name: 'Bricks', x: -40, y: 0.3, z: -34, yaw: Math.PI },
    { name: 'Truss chain', x: -30, y: 0.3, z: -34, yaw: Math.PI },
    { name: 'Wall Hop', x: -48, y: 0.3, z: 40, yaw: Math.PI },
    { name: 'Thin walls', x: -62, y: 0.3, z: -14, yaw: -Math.PI / 2 },
    { name: 'Gaps', x: -76, y: 0.3, z: -21.4, yaw: -Math.PI / 2 },
    { name: 'Corner', x: -99, y: 0.3, z: -18, yaw: Math.PI },
    { name: 'Tunnels', x: -106, y: 0.3, z: 8, yaw: Math.PI / 2 },
    { name: 'Head bump', x: -78, y: 0.3, z: 30, yaw: 0 },
    { name: 'Squisher', x: -76, y: 0.3, z: 46, yaw: 0 },
    { name: 'Steps', x: -104, y: 0.3, z: 43, yaw: 0 },
    { name: 'Slopes', x: -40, y: 0.3, z: 20, yaw: 0 },
    { name: 'Spinner', x: -26, y: 0.9, z: 50, yaw: 0 },
    { name: 'Obby', x: 24, y: 0.5, z: 0, yaw: Math.PI / 2 },
  );
}
