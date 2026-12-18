import type { MapId } from './types.ts';

export interface SolidBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface SolidRamp {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  baseY: number;
  topY: number;
  climbDir: '+z' | '-z' | '+x' | '-x';
}

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface MapLayoutData {
  id: MapId;
  halfSize: number;
  boxes: SolidBox[];
  ramps: SolidRamp[];
  enemySpawns: Vec3Like[];
  deathmatchSpawns: Vec3Like[];
  coopPlayerSpawns: Vec3Like[];
}

export const ARENA_HALF_SIZE = 34;

function mkBox(cx: number, cy: number, cz: number, w: number, h: number, d: number): SolidBox {
  return {
    minX: cx - w / 2,
    maxX: cx + w / 2,
    minY: cy - h / 2,
    maxY: cy + h / 2,
    minZ: cz - d / 2,
    maxZ: cz + d / 2,
  };
}

function makePerimeterBoxes(H: number): SolidBox[] {
  const wallH = 7.5;
  const wallT = 2.0;
  return [
    mkBox(0, wallH / 2, -H - wallT / 2, H * 2 + wallT * 2, wallH, wallT),
    mkBox(0, wallH / 2, H + wallT / 2, H * 2 + wallT * 2, wallH, wallT),
    mkBox(-H - wallT / 2, wallH / 2, 0, wallT, wallH, H * 2),
    mkBox(H + wallT / 2, wallH / 2, 0, wallT, wallH, H * 2),
    // Corner pylons
    mkBox(-H + 1.5, 4.5, -H + 1.5, 3.0, 9.0, 3.0),
    mkBox(H - 1.5, 4.5, -H + 1.5, 3.0, 9.0, 3.0),
    mkBox(-H + 1.5, 4.5, H - 1.5, 3.0, 9.0, 3.0),
    mkBox(H - 1.5, 4.5, H - 1.5, 3.0, 9.0, 3.0),
  ];
}

export const ARENA_WALL_BOXES: SolidBox[] = [
  ...makePerimeterBoxes(ARENA_HALF_SIZE),
  // Central platform
  mkBox(0, 1.2, 0, 10.0, 2.4, 10.0),
  mkBox(-2.8, 2.4 + 0.7, -2.8, 1.4, 1.4, 1.4),
  mkBox(2.8, 2.4 + 0.7, 2.8, 1.4, 1.4, 1.4),
  // North & South flank decks
  mkBox(0, 1.5, -23, 14.0, 3.0, 6.5),
  mkBox(0, 3.0 + 0.575, -20.4, 5.2, 1.15, 0.65),
  mkBox(0, 1.5, 23, 14.0, 3.0, 6.5),
  mkBox(0, 3.0 + 0.575, 20.4, 5.2, 1.15, 0.65),
  // Tactical cover barriers
  mkBox(-18, 0.725, -7, 1.1, 1.45, 4.8),
  mkBox(-18, 0.725, 7, 1.1, 1.45, 4.8),
  mkBox(18, 0.725, -7, 1.1, 1.45, 4.8),
  mkBox(18, 0.725, 7, 1.1, 1.45, 4.8),
  mkBox(-7.5, 0.675, -11.5, 4.2, 1.35, 1.0),
  mkBox(7.5, 0.675, 11.5, 4.2, 1.35, 1.0),
  mkBox(7.5, 0.675, -11.5, 4.2, 1.35, 1.0),
  mkBox(-7.5, 0.675, 11.5, 4.2, 1.35, 1.0),
  // Crates
  mkBox(-24, 1.1, -17, 2.2, 2.2, 2.2),
  mkBox(-21.6, 0.8, -17.4, 1.6, 1.6, 1.6),
  mkBox(-24, 2.2 + 0.7, -17, 1.4, 1.4, 1.4),
  mkBox(24, 1.1, 17, 2.2, 2.2, 2.2),
  mkBox(21.6, 0.8, 17.4, 1.6, 1.6, 1.6),
  mkBox(24, 2.2 + 0.7, 17, 1.4, 1.4, 1.4),
  mkBox(-24, 1.0, 17, 2.0, 2.0, 2.0),
  mkBox(24, 1.0, -17, 2.0, 2.0, 2.0),
  // Pillars
  mkBox(-14, 3.2, -14, 2.4, 6.4, 2.4),
  mkBox(14, 3.2, -14, 2.4, 6.4, 2.4),
  mkBox(-14, 3.2, 14, 2.4, 6.4, 2.4),
  mkBox(14, 3.2, 14, 2.4, 6.4, 2.4),
];

export const ARENA_RAMPS: SolidRamp[] = [
  { minX: -12, maxX: -5, minZ: -2.1, maxZ: 2.1, baseY: 0, topY: 2.4, climbDir: '+x' },
  { minX: 5, maxX: 12, minZ: -2.1, maxZ: 2.1, baseY: 0, topY: 2.4, climbDir: '-x' },
  { minX: -14, maxX: -7, minZ: -24.8, maxZ: -21.2, baseY: 0, topY: 3.0, climbDir: '+x' },
  { minX: 7, maxX: 14, minZ: -24.8, maxZ: -21.2, baseY: 0, topY: 3.0, climbDir: '-x' },
  { minX: -14, maxX: -7, minZ: 21.2, maxZ: 24.8, baseY: 0, topY: 3.0, climbDir: '+x' },
  { minX: 7, maxX: 14, minZ: 21.2, maxZ: 24.8, baseY: 0, topY: 3.0, climbDir: '-x' },
];

export const ARENA_ENEMY_SPAWNS: Vec3Like[] = [
  { x: -28, y: 0, z: -28 },
  { x: 28, y: 0, z: -28 },
  { x: -28, y: 0, z: 28 },
  { x: 28, y: 0, z: 28 },
  { x: -28, y: 0, z: 0 },
  { x: 28, y: 0, z: 0 },
  { x: 0, y: 0, z: -29 },
  { x: 0, y: 0, z: 29 },
  { x: -20, y: 0, z: -28 },
  { x: 20, y: 0, z: 28 },
];

export const DEATHMATCH_SPAWNS: Vec3Like[] = [
  { x: -26, y: 0, z: -26 },
  { x: 26, y: 0, z: -26 },
  { x: -26, y: 0, z: 26 },
  { x: 26, y: 0, z: 26 },
  { x: -26, y: 0, z: 0 },
  { x: 26, y: 0, z: 0 },
  { x: 0, y: 3.0, z: -23 },
  { x: 0, y: 3.0, z: 23 },
];

export const COOP_PLAYER_SPAWNS: Vec3Like[] = [
  { x: -2.2, y: 0, z: 13.5 },
  { x: 2.2, y: 0, z: 13.5 },
  { x: -2.2, y: 0, z: 16.5 },
  { x: 2.2, y: 0, z: 16.5 },
];

const CARGO_DEPOT_BOXES: SolidBox[] = [
  ...makePerimeterBoxes(ARENA_HALF_SIZE),
  // Central overhead skybridge deck (walkable above at y=3.2, clear 2.8m tunnel underneath)
  mkBox(0, 3.0, 0, 20.0, 0.4, 7.0),
  // Four bridge support pillars
  mkBox(-9.4, 1.4, -2.9, 1.2, 2.8, 1.2),
  mkBox(-9.4, 1.4, 2.9, 1.2, 2.8, 1.2),
  mkBox(9.4, 1.4, -2.9, 1.2, 2.8, 1.2),
  mkBox(9.4, 1.4, 2.9, 1.2, 2.8, 1.2),
  // Cover barriers atop the skybridge
  mkBox(-3.8, 3.2 + 0.575, 2.75, 3.4, 1.15, 0.7),
  mkBox(3.8, 3.2 + 0.575, -2.75, 3.4, 1.15, 0.7),
  // North & South loading docks
  mkBox(0, 1.1, -25, 16.0, 2.2, 6.0),
  mkBox(0, 2.2 + 0.6, -22.5, 6.0, 1.2, 0.75),
  mkBox(0, 1.1, 25, 16.0, 2.2, 6.0),
  mkBox(0, 2.2 + 0.6, 22.5, 6.0, 1.2, 0.75),
  // Shipping containers (staggered quadrant lanes + double-stacks)
  mkBox(-16, 1.4, -14, 7.6, 2.8, 3.0),
  mkBox(-24, 1.4, -20, 3.0, 2.8, 7.2),
  mkBox(-24, 4.2, -20, 3.0, 2.8, 5.2),
  mkBox(16, 1.4, -14, 7.6, 2.8, 3.0),
  mkBox(24, 1.4, -20, 3.0, 2.8, 7.2),
  mkBox(-16, 1.4, 14, 7.6, 2.8, 3.0),
  mkBox(-24, 1.4, 20, 3.0, 2.8, 7.2),
  mkBox(16, 1.4, 14, 7.6, 2.8, 3.0),
  mkBox(24, 1.4, 20, 3.0, 2.8, 7.2),
  mkBox(24, 4.2, 20, 3.0, 2.8, 5.2),
  // Midfield tactical jersey barriers
  mkBox(-5.5, 0.65, -10.5, 3.8, 1.3, 0.9),
  mkBox(5.5, 0.65, -10.5, 3.8, 1.3, 0.9),
  mkBox(-5.5, 0.65, 10.5, 3.8, 1.3, 0.9),
  mkBox(5.5, 0.65, 10.5, 3.8, 1.3, 0.9),
  // Side lane & inner crates
  mkBox(-24, 1.1, 0, 2.2, 2.2, 2.2),
  mkBox(24, 1.1, 0, 2.2, 2.2, 2.2),
  mkBox(-12, 0.85, -7.5, 1.7, 1.7, 1.7),
  mkBox(12, 0.85, -7.5, 1.7, 1.7, 1.7),
  mkBox(-12, 0.85, 7.5, 1.7, 1.7, 1.7),
  mkBox(12, 0.85, 7.5, 1.7, 1.7, 1.7),
];

const CARGO_DEPOT_RAMPS: SolidRamp[] = [
  // Skybridge ramps
  { minX: -17, maxX: -10, minZ: -2.3, maxZ: 2.3, baseY: 0, topY: 3.2, climbDir: '+x' },
  { minX: 10, maxX: 17, minZ: -2.3, maxZ: 2.3, baseY: 0, topY: 3.2, climbDir: '-x' },
  // North loading dock ramps
  { minX: -15, maxX: -8, minZ: -27, maxZ: -23, baseY: 0, topY: 2.2, climbDir: '+x' },
  { minX: 8, maxX: 15, minZ: -27, maxZ: -23, baseY: 0, topY: 2.2, climbDir: '-x' },
  // South loading dock ramps
  { minX: -15, maxX: -8, minZ: 23, maxZ: 27, baseY: 0, topY: 2.2, climbDir: '+x' },
  { minX: 8, maxX: 15, minZ: 23, maxZ: 27, baseY: 0, topY: 2.2, climbDir: '-x' },
];

export const MAP_LAYOUTS: Record<MapId, MapLayoutData> = {
  foundry: {
    id: 'foundry',
    halfSize: ARENA_HALF_SIZE,
    boxes: ARENA_WALL_BOXES,
    ramps: ARENA_RAMPS,
    enemySpawns: ARENA_ENEMY_SPAWNS,
    deathmatchSpawns: DEATHMATCH_SPAWNS,
    coopPlayerSpawns: COOP_PLAYER_SPAWNS,
  },
  cargo_depot: {
    id: 'cargo_depot',
    halfSize: ARENA_HALF_SIZE,
    boxes: CARGO_DEPOT_BOXES,
    ramps: CARGO_DEPOT_RAMPS,
    enemySpawns: [
      { x: -29, y: 0, z: -29 },
      { x: 29, y: 0, z: -29 },
      { x: -29, y: 0, z: 29 },
      { x: 29, y: 0, z: 29 },
      { x: -29, y: 0, z: 0 },
      { x: 29, y: 0, z: 0 },
      { x: 0, y: 0, z: -30.5 },
      { x: 0, y: 0, z: 30.5 },
      { x: -18, y: 0, z: -29 },
      { x: 18, y: 0, z: 29 },
    ],
    deathmatchSpawns: [
      { x: -28, y: 0, z: -28 },
      { x: 28, y: 0, z: -28 },
      { x: -28, y: 0, z: 28 },
      { x: 28, y: 0, z: 28 },
      { x: -28, y: 0, z: 0 },
      { x: 28, y: 0, z: 0 },
      { x: 0, y: 2.2, z: -25 },
      { x: 0, y: 2.2, z: 25 },
    ],
    coopPlayerSpawns: [
      { x: -2.2, y: 0, z: 14.5 },
      { x: 2.2, y: 0, z: 14.5 },
      { x: -2.2, y: 0, z: 17.5 },
      { x: 2.2, y: 0, z: 17.5 },
    ],
  },
};

export function getMapLayout(mapId: MapId = 'foundry'): MapLayoutData {
  return MAP_LAYOUTS[mapId] ?? MAP_LAYOUTS.foundry;
}

export function raycastSolidBoxes(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
  boxes: SolidBox[] = ARENA_WALL_BOXES
): number {
  let closest = maxDist;

  // Ground plane y = 0
  if (dy < -1e-6 && oy > 0) {
    const tGround = -oy / dy;
    if (tGround >= 0 && tGround < closest) {
      closest = tGround;
    }
  }

  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    let tmin = 0;
    let tmax = closest;

    if (Math.abs(dx) < 1e-8) {
      if (ox < b.minX || ox > b.maxX) continue;
    } else {
      const inv = 1 / dx;
      let t1 = (b.minX - ox) * inv;
      let t2 = (b.maxX - ox) * inv;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) continue;
    }

    if (Math.abs(dy) < 1e-8) {
      if (oy < b.minY || oy > b.maxY) continue;
    } else {
      const inv = 1 / dy;
      let t1 = (b.minY - oy) * inv;
      let t2 = (b.maxY - oy) * inv;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) continue;
    }

    if (Math.abs(dz) < 1e-8) {
      if (oz < b.minZ || oz > b.maxZ) continue;
    } else {
      const inv = 1 / dz;
      let t1 = (b.minZ - oz) * inv;
      let t2 = (b.maxZ - oz) * inv;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) continue;
    }

    if (tmin >= 0 && tmin < closest) {
      closest = tmin;
    }
  }

  return closest;
}
