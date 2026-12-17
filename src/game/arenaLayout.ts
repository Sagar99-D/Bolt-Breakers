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

export const ARENA_HALF_SIZE = 34;

export const ARENA_WALL_BOXES: SolidBox[] = (() => {
  const H = ARENA_HALF_SIZE;
  const wallH = 7.5;
  const wallT = 2.0;
  const mk = (cx: number, cy: number, cz: number, w: number, h: number, d: number): SolidBox => ({
    minX: cx - w / 2,
    maxX: cx + w / 2,
    minY: cy - h / 2,
    maxY: cy + h / 2,
    minZ: cz - d / 2,
    maxZ: cz + d / 2,
  });

  return [
    // Perimeter walls
    mk(0, wallH / 2, -H - wallT / 2, H * 2 + wallT * 2, wallH, wallT),
    mk(0, wallH / 2, H + wallT / 2, H * 2 + wallT * 2, wallH, wallT),
    mk(-H - wallT / 2, wallH / 2, 0, wallT, wallH, H * 2),
    mk(H + wallT / 2, wallH / 2, 0, wallT, wallH, H * 2),
    // Corner pylons
    mk(-H + 1.5, 4.5, -H + 1.5, 3.0, 9.0, 3.0),
    mk(H - 1.5, 4.5, -H + 1.5, 3.0, 9.0, 3.0),
    mk(-H + 1.5, 4.5, H - 1.5, 3.0, 9.0, 3.0),
    mk(H - 1.5, 4.5, H - 1.5, 3.0, 9.0, 3.0),
    // Central platform
    mk(0, 1.2, 0, 10.0, 2.4, 10.0),
    mk(-2.8, 2.4 + 0.7, -2.8, 1.4, 1.4, 1.4),
    mk(2.8, 2.4 + 0.7, 2.8, 1.4, 1.4, 1.4),
    // North & South flank decks
    mk(0, 1.5, -23, 14.0, 3.0, 6.5),
    mk(0, 3.0 + 0.575, -20.4, 5.2, 1.15, 0.65),
    mk(0, 1.5, 23, 14.0, 3.0, 6.5),
    mk(0, 3.0 + 0.575, 20.4, 5.2, 1.15, 0.65),
    // Tactical cover barriers
    mk(-18, 0.725, -7, 1.1, 1.45, 4.8),
    mk(-18, 0.725, 7, 1.1, 1.45, 4.8),
    mk(18, 0.725, -7, 1.1, 1.45, 4.8),
    mk(18, 0.725, 7, 1.1, 1.45, 4.8),
    mk(-7.5, 0.675, -11.5, 4.2, 1.35, 1.0),
    mk(7.5, 0.675, 11.5, 4.2, 1.35, 1.0),
    mk(7.5, 0.675, -11.5, 4.2, 1.35, 1.0),
    mk(-7.5, 0.675, 11.5, 4.2, 1.35, 1.0),
    // Crates
    mk(-24, 1.1, -17, 2.2, 2.2, 2.2),
    mk(-21.6, 0.8, -17.4, 1.6, 1.6, 1.6),
    mk(-24, 2.2 + 0.7, -17, 1.4, 1.4, 1.4),
    mk(24, 1.1, 17, 2.2, 2.2, 2.2),
    mk(21.6, 0.8, 17.4, 1.6, 1.6, 1.6),
    mk(24, 2.2 + 0.7, 17, 1.4, 1.4, 1.4),
    mk(-24, 1.0, 17, 2.0, 2.0, 2.0),
    mk(24, 1.0, -17, 2.0, 2.0, 2.0),
    // Pillars
    mk(-14, 3.2, -14, 2.4, 6.4, 2.4),
    mk(14, 3.2, -14, 2.4, 6.4, 2.4),
    mk(-14, 3.2, 14, 2.4, 6.4, 2.4),
    mk(14, 3.2, 14, 2.4, 6.4, 2.4),
  ];
})();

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

export function raycastSolidBoxes(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number
): number {
  let closest = maxDist;

  // Ground plane y = 0
  if (dy < -1e-6 && oy > 0) {
    const tGround = -oy / dy;
    if (tGround >= 0 && tGround < closest) {
      closest = tGround;
    }
  }

  for (let i = 0; i < ARENA_WALL_BOXES.length; i++) {
    const b = ARENA_WALL_BOXES[i];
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
