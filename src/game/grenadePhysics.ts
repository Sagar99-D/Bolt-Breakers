import { getMapLayout, raycastSolidBoxes } from './arenaLayout.ts';
import type { SolidRamp } from './arenaLayout.ts';
import { GRENADE_SPEC } from './types.ts';
import type { MapId } from './types.ts';

export interface GrenadePhysicsBody {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function getRampHeightAt(x: number, z: number, curY: number, ramps: SolidRamp[]): number {
  let bestY = 0;
  for (let i = 0; i < ramps.length; i++) {
    const ramp = ramps[i];
    if (x >= ramp.minX && x <= ramp.maxX && z >= ramp.minZ && z <= ramp.maxZ) {
      let t = 0;
      if (ramp.climbDir === '+x') t = (x - ramp.minX) / (ramp.maxX - ramp.minX);
      else if (ramp.climbDir === '-x') t = (ramp.maxX - x) / (ramp.maxX - ramp.minX);
      else if (ramp.climbDir === '+z') t = (z - ramp.minZ) / (ramp.maxZ - ramp.minZ);
      else t = (ramp.maxZ - z) / (ramp.maxZ - ramp.minZ);
      const ry = ramp.baseY + clamp(t, 0, 1) * (ramp.topY - ramp.baseY);
      if (ry <= curY + 0.45 && ry > bestY) {
        bestY = ry;
      }
    }
  }
  return bestY;
}

/**
 * Advances a grenade body by `dt` seconds with solid arena collision & restitution bounces.
 * Returns bounce intensity (0 if no audible bounce, >0 if bounced).
 */
export function stepGrenadePhysics(
  body: GrenadePhysicsBody,
  dt: number,
  mapId: MapId = 'foundry'
): number {
  const layout = getMapLayout(mapId);
  const r = GRENADE_SPEC.ballRadius;
  const rest = GRENADE_SPEC.bounceRestitution;
  const substeps = dt > 0.02 ? 2 : 1;
  const subDt = dt / substeps;
  let maxImpactSpeed = 0;

  for (let step = 0; step < substeps; step++) {
    body.vy -= GRENADE_SPEC.gravity * subDt;
    body.x += body.vx * subDt;
    body.y += body.vy * subDt;
    body.z += body.vz * subDt;

    // Ground & ramp bounce
    const floorY = getRampHeightAt(body.x, body.z, body.y, layout.ramps);
    if (body.y - r < floorY) {
      body.y = floorY + r;
      if (body.vy < 0) {
        const impact = -body.vy;
        if (impact > 1.4 && impact > maxImpactSpeed) maxImpactSpeed = impact;
        body.vy = impact < 1.1 ? 0 : impact * rest;
        body.vx *= 0.64;
        body.vz *= 0.64;
      }
    }

    // Arena wall boxes (sphere vs AABB)
    for (let i = 0; i < layout.boxes.length; i++) {
      const box = layout.boxes[i];
      const cx = clamp(body.x, box.minX, box.maxX);
      const cy = clamp(body.y, box.minY, box.maxY);
      const cz = clamp(body.z, box.minZ, box.maxZ);

      let dx = body.x - cx;
      let dy = body.y - cy;
      let dz = body.z - cz;
      const distSq = dx * dx + dy * dy + dz * dz;

      if (distSq >= r * r) continue;

      let nx = 0;
      let ny = 0;
      let nz = 0;
      let pen = 0;

      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        nx = dx / dist;
        ny = dy / dist;
        nz = dz / dist;
        pen = r - dist;
      } else {
        // Center is inside the box; push out along minimum penetration axis
        const dMinX = body.x - box.minX;
        const dMaxX = box.maxX - body.x;
        const dMinY = body.y - box.minY;
        const dMaxY = box.maxY - body.y;
        const dMinZ = body.z - box.minZ;
        const dMaxZ = box.maxZ - body.z;
        const minAxis = Math.min(dMinX, dMaxX, dMinY, dMaxY, dMinZ, dMaxZ);
        if (minAxis === dMaxY) ny = 1;
        else if (minAxis === dMinY) ny = -1;
        else if (minAxis === dMinX) nx = -1;
        else if (minAxis === dMaxX) nx = 1;
        else if (minAxis === dMinZ) nz = -1;
        else nz = 1;
        pen = minAxis + r;
      }

      body.x += nx * pen;
      body.y += ny * pen;
      body.z += nz * pen;

      const vn = body.vx * nx + body.vy * ny + body.vz * nz;
      if (vn < 0) {
        const impact = -vn;
        if (impact > 1.4 && impact > maxImpactSpeed) maxImpactSpeed = impact;
        const effectiveRest = ny > 0.6 && impact < 1.1 ? 0 : rest;
        body.vx -= (1 + effectiveRest) * vn * nx;
        body.vy -= (1 + effectiveRest) * vn * ny;
        body.vz -= (1 + effectiveRest) * vn * nz;
        if (ny > 0.6) {
          body.vx *= 0.78;
          body.vz *= 0.78;
        }
      }
    }

    // Perimeter safety clamp
    const bound = layout.halfSize - r;
    if (body.x < -bound) {
      body.x = -bound;
      if (body.vx < 0) {
        maxImpactSpeed = Math.max(maxImpactSpeed, -body.vx);
        body.vx = -body.vx * rest;
      }
    } else if (body.x > bound) {
      body.x = bound;
      if (body.vx > 0) {
        maxImpactSpeed = Math.max(maxImpactSpeed, body.vx);
        body.vx = -body.vx * rest;
      }
    }
    if (body.z < -bound) {
      body.z = -bound;
      if (body.vz < 0) {
        maxImpactSpeed = Math.max(maxImpactSpeed, -body.vz);
        body.vz = -body.vz * rest;
      }
    } else if (body.z > bound) {
      body.z = bound;
      if (body.vz > 0) {
        maxImpactSpeed = Math.max(maxImpactSpeed, body.vz);
        body.vz = -body.vz * rest;
      }
    }
  }

  return maxImpactSpeed > 1.4 ? Math.min(1, maxImpactSpeed / 12) : 0;
}

/**
 * Computes frag grenade splash damage against a target center point, honoring solid cover LoS.
 */
export function computeGrenadeSplashDamage(
  gx: number,
  gy: number,
  gz: number,
  tx: number,
  ty: number,
  tz: number,
  mapId: MapId = 'foundry'
): number {
  const layout = getMapLayout(mapId);
  const dx = tx - gx;
  const dy = ty - gy;
  const dz = tz - gz;
  const dist = Math.hypot(dx, dy, dz);
  if (dist > GRENADE_SPEC.radius) return 0;

  if (dist > 1.25) {
    const ox = gx;
    const oy = gy + 0.22;
    const oz = gz;
    const rdx = tx - ox;
    const rdy = ty - oy;
    const rdz = tz - oz;
    const rDist = Math.hypot(rdx, rdy, rdz) || 0.001;
    const wallDist = raycastSolidBoxes(
      ox,
      oy,
      oz,
      rdx / rDist,
      rdy / rDist,
      rdz / rDist,
      rDist,
      layout.boxes
    );
    if (wallDist < rDist - 0.35) {
      return 0;
    }
  }

  if (dist <= GRENADE_SPEC.innerRadius) {
    return GRENADE_SPEC.maxDamage;
  }
  const t =
    1 - (dist - GRENADE_SPEC.innerRadius) / (GRENADE_SPEC.radius - GRENADE_SPEC.innerRadius);
  return Math.round(
    GRENADE_SPEC.minDamage + Math.max(0, t) * (GRENADE_SPEC.maxDamage - GRENADE_SPEC.minDamage)
  );
}
