// Custom R6 rig definition. 1 unit = 1 stud. The origin is between the feet and
// the character faces +Z. Edit these numbers to reshape every avatar.
//
// Each part is a rounded box that can taper (different top/bottom width) and
// lean (the bottom shifts sideways relative to the top).
//   joint : position of the rotation pivot, relative to the parent group
//   offset: position of the mesh centre, relative to the joint

export const HIP_HEIGHT = 2;

export const RIG = {
  torso: {
    parent: 'waist', joint: [0, 0, 0], offset: [0, 1, 0],
    size: { height: 2, topW: 1.8, bottomW: 1.98, depth: 1, radius: 0.08, lean: 0 },
    colorKey: 'torso',
  },
  head: {
    parent: 'waist', joint: [0, 2, 0], offset: [0, 0.61, 0],
    size: { height: 1.2, topW: 1.26, bottomW: 1.26, depth: 1.26, radius: 0.3, lean: 0 },
    colorKey: 'head',
  },
  armL: {
    parent: 'waist', joint: [1.31, 1.7, 0], offset: [0.08, -0.7, 0],
    size: { height: 2, topW: 0.82, bottomW: 0.95, depth: 1, radius: 0.08, lean: 0.2 },
    colorKey: 'arms',
  },
  armR: {
    parent: 'waist', joint: [-1.31, 1.7, 0], offset: [-0.08, -0.7, 0],
    size: { height: 2, topW: 0.82, bottomW: 0.95, depth: 1, radius: 0.08, lean: -0.2 },
    colorKey: 'arms',
  },
  legL: {
    parent: 'body', joint: [0.495, 0, 0], offset: [0, -1, 0],
    size: { height: 2, topW: 0.96, bottomW: 0.95, depth: 0.98, radius: 0.08, lean: 0 },
    colorKey: 'legs',
  },
  legR: {
    parent: 'body', joint: [-0.495, 0, 0], offset: [0, -1, 0],
    size: { height: 2, topW: 0.96, bottomW: 0.95, depth: 0.98, radius: 0.08, lean: 0 },
    colorKey: 'legs',
  },
};

// Network order for ragdoll transforms.
// Face decal on the front of the head, in studs.
export const FACE = { width: 0.82, height: 0.88, y: -0.02, image: 'face.png' };

export const PART_NAMES = ['head', 'torso', 'armL', 'armR', 'legL', 'legR'];

export const DEFAULT_COLORS = { head: '#a3a2a5', torso: '#a3a2a5', arms: '#a3a2a5', legs: '#a3a2a5' };
