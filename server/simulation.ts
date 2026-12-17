import {
  ARENA_ENEMY_SPAWNS,
  ARENA_HALF_SIZE,
  ARENA_RAMPS,
  ARENA_WALL_BOXES,
  COOP_PLAYER_SPAWNS,
  DEATHMATCH_SPAWNS,
  raycastSolidBoxes,
} from '../src/game/arenaLayout.ts';
import {
  DEATHMATCH_WIN_KILLS,
  ENEMY_SPECS,
  GUN_UPGRADE_TIERS,
  WEAPON_ORDER,
  WEAPON_SPECS,
} from '../src/game/types.ts';
import type {
  EnemyType,
  GameMode,
  MatchType,
  NetEnemyAttackEvent,
  NetEnemyState,
  NetMatchEndPayload,
  NetPickupState,
  NetPlayerState,
  NetShotEvent,
  NetStateSnapshot,
  WeaponId,
} from '../src/game/types.ts';

interface ServerWeaponState {
  unlocked: boolean;
  mag: number;
  reserve: number;
}

export interface ServerPlayer {
  id: string;
  name: string;
  isHost: boolean;
  slotIndex: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  activeWeapon: WeaponId;
  loadout: [WeaponId, WeaponId];
  weapons: Record<WeaponId, ServerWeaponState>;
  health: number;
  maxHealth: number;
  armor: number;
  maxArmor: number;
  alive: boolean;
  downed: boolean;
  respawnTimer: number;
  reviveProgress: number;
  reviveHeld: boolean;
  kills: number;
  upgradeKills: number;
  deaths: number;
  headshots: number;
  score: number;
  fireCooldown: number;
  isReloading: boolean;
  reloadTimer: number;
  reloadDuration: number;
}

interface ServerEnemy {
  id: number;
  type: EnemyType;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  attackCooldown: number;
  windupTimer: number;
  strafeSign: number;
  strafeTimer: number;
  moving: boolean;
}

interface ServerEnemyProjectile {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  damage: number;
  life: number;
}

interface ServerPickup {
  id: number;
  kind: 'health' | 'armor' | 'ammo';
  x: number;
  y: number;
  z: number;
  ttl: number;
}

export interface SimulationCallbacks {
  onState: (snapshot: NetStateSnapshot) => void;
  onShot: (event: NetShotEvent) => void;
  onEnemyAttack: (event: NetEnemyAttackEvent) => void;
  onPlayerUpgraded: (playerId: string, weapon: WeaponId) => void;
  onPlayerHitFeedback: (attackerId: string, hitType: 'body' | 'head', killed: boolean) => void;
  onPlayerDamaged: (playerId: string) => void;
  onPickupCollected: (playerId: string, kind: 'health' | 'armor' | 'ammo', notice: string) => void;
  onBanner: (banner: string) => void;
  onMatchEnded: (payload: NetMatchEndPayload) => void;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function createInitialWeapons(mode: GameMode, loadout: [WeaponId, WeaponId]): Record<WeaponId, ServerWeaponState> {
  const out = {} as Record<WeaponId, ServerWeaponState>;
  for (const id of WEAPON_ORDER) {
    const sp = WEAPON_SPECS[id];
    const unlocked = mode === 'free_loadout' ? id === loadout[0] || id === loadout[1] : id === 'pistol';
    out[id] = {
      unlocked,
      mag: sp.magSize,
      reserve: sp.maxReserve > 0 ? sp.maxReserve : -1,
    };
  }
  return out;
}

function rayVsSphere(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  cx: number,
  cy: number,
  cz: number,
  radius: number,
  maxDist: number
): number | null {
  const lx = ox - cx;
  const ly = oy - cy;
  const lz = oz - cz;
  const b = lx * dx + ly * dy + lz * dz;
  const c = lx * lx + ly * ly + lz * lz - radius * radius;
  if (c > 0 && b > 0) return null;
  const disc = b * b - c;
  if (disc < 0) return null;
  let t = -b - Math.sqrt(disc);
  if (t < 0) t = 0;
  if (t > maxDist) return null;
  return t;
}

function rayVsVerticalCylinder(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  cx: number,
  baseY: number,
  cz: number,
  radius: number,
  height: number,
  maxDist: number
): number | null {
  // Check XZ circle intersection
  const lx = ox - cx;
  const lz = oz - cz;
  const a = dx * dx + dz * dz;
  if (a < 1e-8) {
    if (lx * lx + lz * lz <= radius * radius) {
      if (oy >= baseY && oy <= baseY + height) return 0;
    }
    return null;
  }
  const b = lx * dx + lz * dz;
  const c = lx * lx + lz * lz - radius * radius;
  const disc = b * b - a * c;
  if (disc < 0) return null;
  const sqrtD = Math.sqrt(disc);
  let t = (-b - sqrtD) / a;
  if (t < 0) t = (-b + sqrtD) / a;
  if (t < 0 || t > maxDist) return null;
  const hitY = oy + dy * t;
  if (hitY < baseY || hitY > baseY + height) return null;
  return t;
}

export class RoomSimulation {
  public mode: GameMode;
  public matchType: MatchType;
  public players = new Map<string, ServerPlayer>();
  public enemies: ServerEnemy[] = [];
  private enemyProjectiles: ServerEnemyProjectile[] = [];
  private pickups: ServerPickup[] = [];

  private tickCount = 0;
  private nextEnemyId = 1;
  private nextPickupId = 1;

  public wave = 1;
  private waveQueue: EnemyType[] = [];
  private spawnTimer = 0;
  private waveIntermissionTimer = 0;
  private ended = false;

  private callbacks: SimulationCallbacks;

  constructor(mode: GameMode, matchType: MatchType, callbacks: SimulationCallbacks) {
    this.mode = mode;
    this.matchType = matchType;
    this.callbacks = callbacks;
  }

  public initPlayerState(p: ServerPlayer, index: number): void {
    const spawnList = this.matchType === 'deathmatch' ? DEATHMATCH_SPAWNS : COOP_PLAYER_SPAWNS;
    const sp = spawnList[index % spawnList.length];
    p.x = sp.x;
    p.y = sp.y;
    p.z = sp.z;
    p.yaw = 0;
    p.pitch = 0;
    p.weapons = createInitialWeapons(this.mode, p.loadout);
    p.activeWeapon = this.mode === 'free_loadout' ? p.loadout[0] : 'pistol';
    p.health = 100;
    p.maxHealth = 100;
    p.armor = 50;
    p.maxArmor = 100;
    p.alive = true;
    p.downed = false;
    p.respawnTimer = 0;
    p.reviveProgress = 0;
    p.reviveHeld = false;
    p.kills = 0;
    p.upgradeKills = 0;
    p.deaths = 0;
    p.headshots = 0;
    p.score = 0;
    p.fireCooldown = 0;
    p.isReloading = false;
    p.reloadTimer = 0;
    p.reloadDuration = 1;
  }

  public start(): void {
    this.ended = false;
    this.enemies = [];
    this.enemyProjectiles = [];
    this.pickups = [];
    this.tickCount = 0;
    this.wave = 1;
    this.waveQueue = [];
    this.waveIntermissionTimer = 0;

    let idx = 0;
    for (const p of this.players.values()) {
      this.initPlayerState(p, idx++);
    }

    if (this.matchType === 'coop') {
      this.startWave(1);
    } else {
      this.callbacks.onBanner('DEATHMATCH — FIRST TO 40 KILLS');
    }
  }

  private startWave(waveNum: number): void {
    this.wave = waveNum;
    const playerMult = Math.max(1, this.players.size);
    const totalCount = 4 + waveNum * 3 + (playerMult - 1) * 2;
    const queue: EnemyType[] = [];

    for (let i = 0; i < totalCount; i++) {
      const r = Math.random();
      if (waveNum >= 3 && r < Math.min(0.28, 0.12 + (waveNum - 2) * 0.04)) {
        queue.push('heavy');
      } else if (waveNum >= 2 && r < 0.56) {
        queue.push('fast');
      } else if (waveNum === 1 && i >= totalCount - 2) {
        queue.push('fast');
      } else {
        queue.push('normal');
      }
    }

    this.waveQueue = queue;
    this.spawnTimer = 0.5;
    this.callbacks.onBanner(`WAVE ${waveNum} INCOMING`);
  }

  public handlePlayerPose(
    playerId: string,
    x: number,
    y: number,
    z: number,
    yaw: number,
    pitch: number,
    reviveHeld: boolean
  ): void {
    const p = this.players.get(playerId);
    if (!p || !p.alive || p.downed || this.ended) return;

    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
    if (!Number.isFinite(yaw) || !Number.isFinite(pitch)) return;

    // Anti-teleport / arena bounds clamp
    const bound = ARENA_HALF_SIZE - 0.55;
    const dx = x - p.x;
    const dz = z - p.z;
    const horizStep = Math.hypot(dx, dz);
    if (horizStep > 3.5) {
      const scale = 3.5 / horizStep;
      p.x = clamp(p.x + dx * scale, -bound, bound);
      p.z = clamp(p.z + dz * scale, -bound, bound);
    } else {
      p.x = clamp(x, -bound, bound);
      p.z = clamp(z, -bound, bound);
    }
    p.y = clamp(y, 0, 12);
    p.yaw = yaw;
    p.pitch = clamp(pitch, -1.55, 1.55);
    p.reviveHeld = Boolean(reviveHeld);
  }

  public handlePlayerSwitch(playerId: string, weaponId: WeaponId): void {
    const p = this.players.get(playerId);
    if (!p || !p.alive || p.downed || this.ended) return;
    if (this.mode !== 'free_loadout') return;
    if (weaponId !== p.loadout[0] && weaponId !== p.loadout[1]) return;
    if (p.activeWeapon === weaponId) return;

    p.activeWeapon = weaponId;
    p.isReloading = false;
    p.reloadTimer = 0;
  }

  public handlePlayerReload(playerId: string): void {
    const p = this.players.get(playerId);
    if (!p || !p.alive || p.downed || this.ended || p.isReloading) return;
    const spec = WEAPON_SPECS[p.activeWeapon];
    const st = p.weapons[p.activeWeapon];
    if (st.mag >= spec.magSize || st.reserve === 0) return;

    p.isReloading = true;
    p.reloadDuration = spec.reloadTime;
    p.reloadTimer = spec.reloadTime;
  }

  public handlePlayerFire(
    playerId: string,
    ox: number,
    oy: number,
    oz: number,
    dirX: number,
    dirY: number,
    dirZ: number,
    isAiming: boolean
  ): void {
    const p = this.players.get(playerId);
    if (!p || !p.alive || p.downed || this.ended) return;
    if (p.isReloading || p.fireCooldown > 0.02) return;

    const spec = WEAPON_SPECS[p.activeWeapon];
    const st = p.weapons[p.activeWeapon];
    if (st.mag <= 0) {
      this.handlePlayerReload(playerId);
      return;
    }

    // Validate origin near player's eye position
    const eyeX = p.x;
    const eyeY = p.y + 1.6;
    const eyeZ = p.z;
    const originDist = Math.hypot(ox - eyeX, oy - eyeY, oz - eyeZ);
    const useOx = originDist < 1.6 && Number.isFinite(ox) ? ox : eyeX;
    const useOy = originDist < 1.6 && Number.isFinite(oy) ? oy : eyeY;
    const useOz = originDist < 1.6 && Number.isFinite(oz) ? oz : eyeZ;

    const len = Math.hypot(dirX, dirY, dirZ);
    if (len < 0.001 || !Number.isFinite(len)) return;
    const fx = dirX / len;
    const fy = dirY / len;
    const fz = dirZ / len;

    // Build orthonormal basis for server-side pellet spread
    let rx = -fz;
    let ry = 0;
    let rz = fx;
    const rLen = Math.hypot(rx, rz);
    if (rLen < 1e-5) {
      rx = 1;
      rz = 0;
    } else {
      rx /= rLen;
      rz /= rLen;
    }
    const ux = ry * fz - rz * fy;
    const uy = rz * fx - rx * fz;
    const uz = rx * fy - ry * fx;

    st.mag -= 1;
    p.fireCooldown = Math.max(0.04, 1 / spec.fireRate - 0.02);

    const spread = isAiming ? spec.adsSpread : spec.baseSpread;
    const tracers: NetShotEvent['tracers'] = [];
    let bestHit: 'none' | 'body' | 'head' = 'none';
    let anyKill = false;

    for (let i = 0; i < spec.pellets; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = Math.sqrt(Math.random()) * spread;
      const sx = Math.cos(ang) * rad;
      const sy = Math.sin(ang) * rad;
      let dx = fx + rx * sx + ux * sy;
      let dy = fy + ry * sx + uy * sy;
      let dz = fz + rz * sx + uz * sy;
      const dLen = Math.hypot(dx, dy, dz);
      dx /= dLen;
      dy /= dLen;
      dz /= dLen;

      const worldDist = raycastSolidBoxes(useOx, useOy, useOz, dx, dy, dz, spec.range);
      let hitDist = worldDist;
      let hitType: 'none' | 'world' | 'body' | 'head' = worldDist < spec.range ? 'world' : 'none';

      if (this.matchType === 'coop') {
        let hitEnemy: ServerEnemy | null = null;
        let isHead = false;

        for (const e of this.enemies) {
          const eSpec = ENEMY_SPECS[e.type];
          const s = eSpec.scale;
          const headCenterY = e.y + 1.56 * s;
          const headR = 0.25 * s;

          const tHead = rayVsSphere(
            useOx,
            useOy,
            useOz,
            dx,
            dy,
            dz,
            e.x,
            headCenterY,
            e.z,
            headR,
            hitDist
          );
          if (tHead !== null && tHead < hitDist) {
            hitDist = tHead;
            hitEnemy = e;
            isHead = true;
            hitType = 'head';
          }

          const tBody = rayVsVerticalCylinder(
            useOx,
            useOy,
            useOz,
            dx,
            dy,
            dz,
            e.x,
            e.y,
            e.z,
            eSpec.hitboxRadius,
            eSpec.height * 0.85,
            hitDist
          );
          if (tBody !== null && tBody < hitDist) {
            hitDist = tBody;
            hitEnemy = e;
            isHead = false;
            hitType = 'body';
          }
        }

        if (hitEnemy) {
          let dmg = spec.damage;
          if (p.activeWeapon === 'shotgun' && hitDist > 12) {
            dmg = Math.round(dmg * Math.max(0.35, 1 - (hitDist - 12) / 30));
          }
          if (isHead) dmg *= 2;
          if (isHead) bestHit = 'head';
          else if (bestHit === 'none') bestHit = 'body';

          hitEnemy.hp -= dmg;
          if (hitEnemy.hp <= 0) {
            anyKill = true;
            this.onEnemyKilled(p, hitEnemy, isHead);
          }
        }
      } else {
        // Deathmatch PvP hit detection
        let hitVictim: ServerPlayer | null = null;
        let isHead = false;

        for (const other of this.players.values()) {
          if (other.id === p.id || !other.alive || other.downed) continue;

          const tHead = rayVsSphere(
            useOx,
            useOy,
            useOz,
            dx,
            dy,
            dz,
            other.x,
            other.y + 1.56,
            other.z,
            0.24,
            hitDist
          );
          if (tHead !== null && tHead < hitDist) {
            hitDist = tHead;
            hitVictim = other;
            isHead = true;
            hitType = 'head';
          }

          const tBody = rayVsVerticalCylinder(
            useOx,
            useOy,
            useOz,
            dx,
            dy,
            dz,
            other.x,
            other.y,
            other.z,
            0.48,
            1.45,
            hitDist
          );
          if (tBody !== null && tBody < hitDist) {
            hitDist = tBody;
            hitVictim = other;
            isHead = false;
            hitType = 'body';
          }
        }

        if (hitVictim) {
          let dmg = spec.damage;
          if (p.activeWeapon === 'shotgun' && hitDist > 12) {
            dmg = Math.round(dmg * Math.max(0.35, 1 - (hitDist - 12) / 30));
          }
          if (isHead) dmg *= 2;
          if (isHead) bestHit = 'head';
          else if (bestHit === 'none') bestHit = 'body';

          const killed = this.applyDamageToPlayer(hitVictim, dmg);
          if (killed) {
            anyKill = true;
            this.onPvpKill(p, hitVictim, isHead);
          }
        }
      }

      tracers.push({
        sx: useOx,
        sy: useOy - 0.08,
        sz: useOz,
        ex: useOx + dx * hitDist,
        ey: useOy + dy * hitDist,
        ez: useOz + dz * hitDist,
        hitType,
      });
    }

    this.callbacks.onShot({
      shooterId: p.id,
      weaponId: p.activeWeapon,
      tracers,
    });

    if (bestHit !== 'none') {
      this.callbacks.onPlayerHitFeedback(p.id, bestHit, anyKill);
    }

    if (st.mag === 0 && (st.reserve > 0 || st.reserve < 0)) {
      this.handlePlayerReload(p.id);
    }
  }

  private checkGunUpgrade(p: ServerPlayer): void {
    if (this.mode !== 'gun_upgrade') return;
    let targetTier = GUN_UPGRADE_TIERS[0];
    for (const tier of GUN_UPGRADE_TIERS) {
      if (p.upgradeKills >= tier.killsRequired) {
        targetTier = tier;
      }
    }
    if (targetTier.weapon !== p.activeWeapon) {
      const nextSpec = WEAPON_SPECS[targetTier.weapon];
      p.weapons[targetTier.weapon] = {
        unlocked: true,
        mag: nextSpec.magSize,
        reserve: nextSpec.maxReserve > 0 ? nextSpec.maxReserve : -1,
      };
      p.activeWeapon = targetTier.weapon;
      p.isReloading = false;
      p.reloadTimer = 0;
      this.callbacks.onPlayerUpgraded(p.id, targetTier.weapon);
    }
  }

  private onEnemyKilled(killer: ServerPlayer, enemy: ServerEnemy, byHeadshot: boolean): void {
    const spec = ENEMY_SPECS[enemy.type];
    killer.kills += 1;
    killer.upgradeKills += 1;
    if (byHeadshot) killer.headshots += 1;
    killer.score += spec.score + (byHeadshot ? 50 : 0);

    this.checkGunUpgrade(killer);

    const dropRoll = Math.random();
    let kind: 'health' | 'armor' | 'ammo' | null = null;
    if (dropRoll < 0.42) kind = 'ammo';
    else if (dropRoll < 0.68) kind = 'health';
    else if (dropRoll < 0.88) kind = 'armor';

    if (kind) {
      this.pickups.push({
        id: this.nextPickupId++,
        kind,
        x: enemy.x,
        y: enemy.y,
        z: enemy.z,
        ttl: 26,
      });
    }

    this.enemies = this.enemies.filter((e) => e.id !== enemy.id);
  }

  private onPvpKill(killer: ServerPlayer, victim: ServerPlayer, byHeadshot: boolean): void {
    killer.kills += 1;
    killer.upgradeKills += 1;
    if (byHeadshot) killer.headshots += 1;
    killer.score += 150 + (byHeadshot ? 50 : 0);

    this.checkGunUpgrade(killer);

    if (killer.kills >= DEATHMATCH_WIN_KILLS) {
      this.ended = true;
      this.callbacks.onMatchEnded({
        reason: 'victory',
        winnerId: killer.id,
        winnerName: killer.name,
        matchType: this.matchType,
        mode: this.mode,
        wave: this.wave,
        scoreboard: this.getSerializedPlayers(),
      });
    }
  }

  private applyDamageToPlayer(target: ServerPlayer, damage: number): boolean {
    if (!target.alive || target.downed) return false;

    let rem = damage;
    if (target.armor > 0) {
      const absorbed = Math.min(target.armor, Math.round(damage * 0.65));
      target.armor -= absorbed;
      rem -= absorbed;
    }
    target.health = Math.max(0, target.health - rem);
    this.callbacks.onPlayerDamaged(target.id);

    if (target.health <= 0) {
      target.deaths += 1;
      target.isReloading = false;
      target.reloadTimer = 0;

      if (this.matchType === 'deathmatch') {
        target.alive = false;
        target.respawnTimer = 3.0;
        if (this.mode === 'gun_upgrade') {
          target.upgradeKills = 0;
          target.activeWeapon = 'pistol';
          target.weapons = createInitialWeapons('gun_upgrade', target.loadout);
        }
        return true;
      }

      // Co-op: down player if teammates remain, or team wipe
      target.downed = true;
      target.reviveProgress = 0;
      const anyStanding = Array.from(this.players.values()).some(
        (pl) => pl.alive && !pl.downed
      );
      if (!anyStanding) {
        this.ended = true;
        // Reset Gun Upgrade players to Pistol on wipe
        if (this.mode === 'gun_upgrade') {
          for (const pl of this.players.values()) {
            pl.activeWeapon = 'pistol';
            pl.upgradeKills = 0;
            pl.weapons = createInitialWeapons('gun_upgrade', pl.loadout);
          }
        }
        this.callbacks.onMatchEnded({
          reason: 'team_wiped',
          winnerId: null,
          winnerName: null,
          matchType: this.matchType,
          mode: this.mode,
          wave: this.wave,
          scoreboard: this.getSerializedPlayers(),
        });
      }
      return true;
    }

    return false;
  }

  private getFloorHeightForEnemy(x: number, z: number, curY: number, r: number): number {
    let bestY = 0;
    for (const ramp of ARENA_RAMPS) {
      if (x >= ramp.minX && x <= ramp.maxX && z >= ramp.minZ && z <= ramp.maxZ) {
        let t = 0;
        if (ramp.climbDir === '+x') t = (x - ramp.minX) / (ramp.maxX - ramp.minX);
        else if (ramp.climbDir === '-x') t = (ramp.maxX - x) / (ramp.maxX - ramp.minX);
        else if (ramp.climbDir === '+z') t = (z - ramp.minZ) / (ramp.maxZ - ramp.minZ);
        else t = (ramp.maxZ - z) / (ramp.maxZ - ramp.minZ);
        const ry = ramp.baseY + clamp(t, 0, 1) * (ramp.topY - ramp.baseY);
        if (ry <= curY + 0.7 && ry > bestY) bestY = ry;
      }
    }
    for (const box of ARENA_WALL_BOXES) {
      if (x + r > box.minX && x - r < box.maxX && z + r > box.minZ && z - r < box.maxZ) {
        if (box.maxY <= curY + 0.5 && box.maxY > bestY) bestY = box.maxY;
      }
    }
    return bestY;
  }

  private pickFarthestSpawn(fromPlayers: ServerPlayer[], candidates: Array<{ x: number; y: number; z: number }>) {
    if (fromPlayers.length === 0) return candidates[0];
    let best = candidates[0];
    let bestMinDist = -1;
    for (const c of candidates) {
      let minD = Infinity;
      for (const p of fromPlayers) {
        if (!p.alive) continue;
        const d = (c.x - p.x) ** 2 + (c.z - p.z) ** 2;
        if (d < minD) minD = d;
      }
      if (minD > bestMinDist) {
        bestMinDist = minD;
        best = c;
      }
    }
    return best;
  }

  public step(dt: number): void {
    if (this.ended || this.players.size === 0) return;
    this.tickCount += 1;

    // 1. Update player cooldowns, reloads, Deathmatch respawns, and Co-op revives
    for (const p of this.players.values()) {
      p.fireCooldown = Math.max(0, p.fireCooldown - dt);

      if (p.isReloading) {
        p.reloadTimer -= dt;
        if (p.reloadTimer <= 0) {
          const sp = WEAPON_SPECS[p.activeWeapon];
          const st = p.weapons[p.activeWeapon];
          if (st.reserve < 0) {
            st.mag = sp.magSize;
          } else {
            const take = Math.min(sp.magSize - st.mag, st.reserve);
            st.mag += take;
            st.reserve -= take;
          }
          p.isReloading = false;
          p.reloadTimer = 0;
        }
      }

      if (this.matchType === 'deathmatch' && !p.alive) {
        p.respawnTimer -= dt;
        if (p.respawnTimer <= 0) {
          const others = Array.from(this.players.values()).filter((o) => o.id !== p.id && o.alive);
          const sp = this.pickFarthestSpawn(others, DEATHMATCH_SPAWNS);
          p.x = sp.x;
          p.y = sp.y;
          p.z = sp.z;
          p.health = p.maxHealth;
          p.armor = 50;
          p.alive = true;
          p.respawnTimer = 0;
          // Refill active weapon ammo on respawn
          const wsp = WEAPON_SPECS[p.activeWeapon];
          p.weapons[p.activeWeapon] = {
            unlocked: true,
            mag: wsp.magSize,
            reserve: wsp.maxReserve > 0 ? wsp.maxReserve : -1,
          };
        }
      }

      // Co-op teammate revive
      if (this.matchType === 'coop' && p.downed) {
        let reviver: ServerPlayer | null = null;
        for (const other of this.players.values()) {
          if (other.id === p.id || !other.alive || other.downed || !other.reviveHeld) continue;
          const dist = Math.hypot(other.x - p.x, other.y - p.y, other.z - p.z);
          if (dist <= 3.1) {
            reviver = other;
            break;
          }
        }
        if (reviver) {
          p.reviveProgress = Math.min(1, p.reviveProgress + dt * 0.52);
          if (p.reviveProgress >= 1) {
            p.downed = false;
            p.reviveProgress = 0;
            p.health = 50;
            p.armor = 25;
            reviver.score += 100;
            this.callbacks.onBanner(`${reviver.name} REVIVED ${p.name}`);
          }
        } else {
          p.reviveProgress = Math.max(0, p.reviveProgress - dt * 0.35);
        }
      }
    }

    // 2. Co-op Wave Spawning, Enemies & Pickups
    if (this.matchType === 'coop') {
      if (this.waveQueue.length > 0) {
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0 && this.enemies.length < 16) {
          const type = this.waveQueue.shift()!;
          const standing = Array.from(this.players.values()).filter((p) => p.alive && !p.downed);
          const sp = this.pickFarthestSpawn(standing, ARENA_ENEMY_SPAWNS);
          const spec = ENEMY_SPECS[type];
          const waveScale = 1 + (this.wave - 1) * 0.14;
          const maxHp = Math.round(spec.maxHp * waveScale);
          this.enemies.push({
            id: this.nextEnemyId++,
            type,
            x: sp.x + (Math.random() - 0.5) * 2.4,
            y: 0,
            z: sp.z + (Math.random() - 0.5) * 2.4,
            yaw: 0,
            hp: maxHp,
            maxHp,
            attackCooldown: 0.7 + Math.random() * 0.8,
            windupTimer: 0,
            strafeSign: Math.random() < 0.5 ? 1 : -1,
            strafeTimer: 1.5 + Math.random() * 2,
            moving: false,
          });
          this.spawnTimer = Math.max(0.4, 1.3 - this.wave * 0.08);
        }
      } else if (this.enemies.length === 0) {
        if (this.waveIntermissionTimer <= 0) {
          const bonus = this.wave * 150;
          for (const pl of this.players.values()) {
            pl.score += bonus;
          }
          this.callbacks.onBanner(`WAVE ${this.wave} CLEARED  +${bonus}`);
          this.waveIntermissionTimer = 2.8;
        } else {
          this.waveIntermissionTimer -= dt;
          if (this.waveIntermissionTimer <= 0) {
            this.startWave(this.wave + 1);
          }
        }
      }

      // Update enemies
      const standingPlayers = Array.from(this.players.values()).filter((p) => p.alive && !p.downed);
      for (const e of this.enemies) {
        const spec = ENEMY_SPECS[e.type];
        if (standingPlayers.length === 0) continue;

        // Target closest standing player
        let target = standingPlayers[0];
        let bestDistSq = Infinity;
        for (const p of standingPlayers) {
          const dSq = (p.x - e.x) ** 2 + (p.z - e.z) ** 2;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            target = p;
          }
        }

        const dx = target.x - e.x;
        const dz = target.z - e.z;
        const dist = Math.hypot(dx, dz) || 0.001;
        const dirX = dx / dist;
        const dirZ = dz / dist;
        e.yaw = Math.atan2(dirX, dirZ);

        e.strafeTimer -= dt;
        if (e.strafeTimer <= 0) {
          e.strafeTimer = 1.6 + Math.random() * 1.8;
          e.strafeSign *= -1;
        }

        const eyeY = e.y + spec.height * 0.72;
        const pAimY = target.y + 1.35;
        const losVecX = target.x - e.x;
        const losVecY = pAimY - eyeY;
        const losVecZ = target.z - e.z;
        const losDist = Math.hypot(losVecX, losVecY, losVecZ) || 0.001;
        const wallDist = raycastSolidBoxes(
          e.x,
          eyeY,
          e.z,
          losVecX / losDist,
          losVecY / losDist,
          losVecZ / losDist,
          losDist
        );
        const canSee = dist < spec.attackRange + 6 && wallDist >= losDist - 0.15;

        let sx = 0;
        let sz = 0;
        let spd = spec.speed;
        if (!spec.ranged) {
          if (dist > 1.7) {
            sx = dirX;
            sz = dirZ;
          }
        } else {
          const pref = e.type === 'heavy' ? 12 : 9.5;
          if (dist > pref || !canSee) {
            sx = dirX;
            sz = dirZ;
          } else {
            sx = -dirZ * e.strafeSign;
            sz = dirX * e.strafeSign;
            spd *= 0.6;
          }
        }

        for (const other of this.enemies) {
          if (other === e) continue;
          const ox = e.x - other.x;
          const oz = e.z - other.z;
          const odSq = ox * ox + oz * oz;
          const minSep = spec.hitboxRadius + ENEMY_SPECS[other.type].hitboxRadius + 0.35;
          if (odSq > 0.0001 && odSq < minSep * minSep) {
            const od = Math.sqrt(odSq);
            const push = ((minSep - od) / minSep) * 1.4;
            sx += (ox / od) * push;
            sz += (oz / od) * push;
          }
        }

        const sLen = Math.hypot(sx, sz);
        e.moving = sLen > 0.05;
        if (sLen > 0.001) {
          sx /= sLen;
          sz /= sLen;
        }

        const r = spec.hitboxRadius;
        e.x += sx * spd * dt;
        for (const box of ARENA_WALL_BOXES) {
          if (box.minY < 1.8 && box.maxY > 0.25) {
            if (e.z + r > box.minZ && e.z - r < box.maxZ && e.x + r > box.minX && e.x - r < box.maxX) {
              const pL = box.minX - r - e.x;
              const pR = box.maxX + r - e.x;
              e.x = Math.abs(pL) < Math.abs(pR) ? box.minX - r : box.maxX + r;
            }
          }
        }
        e.z += sz * spd * dt;
        for (const box of ARENA_WALL_BOXES) {
          if (box.minY < 1.8 && box.maxY > 0.25) {
            if (e.x + r > box.minX && e.x - r < box.maxX && e.z + r > box.minZ && e.z - r < box.maxZ) {
              const pB = box.minZ - r - e.z;
              const pF = box.maxZ + r - e.z;
              e.z = Math.abs(pB) < Math.abs(pF) ? box.minZ - r : box.maxZ + r;
            }
          }
        }

        const bound = ARENA_HALF_SIZE - r - 0.3;
        e.x = clamp(e.x, -bound, bound);
        e.z = clamp(e.z, -bound, bound);
        const floorY = this.getFloorHeightForEnemy(e.x, e.z, e.y, r);
        e.y += (floorY - e.y) * Math.min(1, dt * 14);

        // Attack
        e.attackCooldown -= dt;
        if (e.windupTimer > 0) {
          e.windupTimer -= dt;
          if (e.windupTimer <= 0) {
            e.attackCooldown = spec.attackRate + Math.random() * 0.35;
            if (!spec.ranged) {
              if (dist <= spec.attackRange + 0.65) {
                this.applyDamageToPlayer(target, spec.damage);
              }
              this.callbacks.onEnemyAttack({
                enemyId: e.id,
                enemyType: e.type,
                ox: e.x,
                oy: eyeY,
                oz: e.z,
                tx: target.x,
                ty: target.y + 1.2,
                tz: target.z,
                ranged: false,
              });
            } else {
              const tx = target.x + (Math.random() - 0.5) * 0.7;
              const ty = target.y + 1.25 + (Math.random() - 0.5) * 0.4;
              const tz = target.z + (Math.random() - 0.5) * 0.7;
              const pDirX = tx - e.x;
              const pDirY = ty - eyeY;
              const pDirZ = tz - e.z;
              const pLen = Math.hypot(pDirX, pDirY, pDirZ) || 1;
              const projSpeed = e.type === 'heavy' ? 22 : 27;
              this.enemyProjectiles.push({
                x: e.x,
                y: eyeY,
                z: e.z,
                vx: (pDirX / pLen) * projSpeed,
                vy: (pDirY / pLen) * projSpeed,
                vz: (pDirZ / pLen) * projSpeed,
                damage: spec.damage,
                life: 3.2,
              });
              this.callbacks.onEnemyAttack({
                enemyId: e.id,
                enemyType: e.type,
                ox: e.x,
                oy: eyeY,
                oz: e.z,
                tx,
                ty,
                tz,
                ranged: true,
              });
            }
          }
        } else if (e.attackCooldown <= 0 && dist <= spec.attackRange && (canSee || !spec.ranged)) {
          e.windupTimer = spec.ranged ? 0.24 : 0.16;
        }
      }

      // Enemy projectiles vs players & arena
      for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
        const pr = this.enemyProjectiles[i];
        pr.life -= dt;
        pr.x += pr.vx * dt;
        pr.y += pr.vy * dt;
        pr.z += pr.vz * dt;
        let remove = pr.life <= 0 || pr.y <= 0.05;

        if (!remove) {
          for (const pl of standingPlayers) {
            const px = pr.x - pl.x;
            const pz = pr.z - pl.z;
            const py = pr.y - (pl.y + 1.0);
            if (px * px + pz * pz < 0.58 * 0.58 && Math.abs(py) < 0.98) {
              this.applyDamageToPlayer(pl, pr.damage);
              remove = true;
              break;
            }
          }
        }
        if (!remove) {
          for (const box of ARENA_WALL_BOXES) {
            if (
              pr.x > box.minX &&
              pr.x < box.maxX &&
              pr.y > box.minY &&
              pr.y < box.maxY &&
              pr.z > box.minZ &&
              pr.z < box.maxZ
            ) {
              remove = true;
              break;
            }
          }
        }
        if (remove) this.enemyProjectiles.splice(i, 1);
      }

      // Pickups
      for (let i = this.pickups.length - 1; i >= 0; i--) {
        const pk = this.pickups[i];
        pk.ttl -= dt;
        if (pk.ttl <= 0) {
          this.pickups.splice(i, 1);
          continue;
        }
        for (const pl of standingPlayers) {
          const dSq = (pk.x - pl.x) ** 2 + (pk.z - pl.z) ** 2;
          if (dSq < 1.9 * 1.9 && Math.abs(pk.y - pl.y) < 2.2) {
            let collected = false;
            if (pk.kind === 'health' && pl.health < pl.maxHealth) {
              pl.health = Math.min(pl.maxHealth, pl.health + 28);
              collected = true;
              this.callbacks.onPickupCollected(pl.id, 'health', '+28 HEALTH');
            } else if (pk.kind === 'armor' && pl.armor < pl.maxArmor) {
              pl.armor = Math.min(pl.maxArmor, pl.armor + 30);
              collected = true;
              this.callbacks.onPickupCollected(pl.id, 'armor', '+30 ARMOR');
            } else if (pk.kind === 'ammo') {
              let added = false;
              for (const wid of WEAPON_ORDER) {
                const st = pl.weapons[wid];
                const wsp = WEAPON_SPECS[wid];
                if (st.unlocked && wsp.maxReserve > 0 && st.reserve < wsp.maxReserve) {
                  st.reserve = Math.min(wsp.maxReserve, st.reserve + Math.max(2, Math.ceil(wsp.magSize * 0.8)));
                  added = true;
                }
              }
              if (added) {
                collected = true;
                this.callbacks.onPickupCollected(pl.id, 'ammo', '+AMMO RESUPPLY');
              }
            }
            if (collected) {
              this.pickups.splice(i, 1);
              break;
            }
          }
        }
      }
    }

    // Broadcast authoritative snapshot
    this.callbacks.onState(this.getSnapshot());
  }

  public getSerializedPlayers(): NetPlayerState[] {
    return Array.from(this.players.values()).map((p) => {
      const st = p.weapons[p.activeWeapon];
      return {
        id: p.id,
        name: p.name,
        isHost: p.isHost,
        slotIndex: p.slotIndex,
        x: p.x,
        y: p.y,
        z: p.z,
        yaw: p.yaw,
        pitch: p.pitch,
        activeWeapon: p.activeWeapon,
        loadout: [p.loadout[0], p.loadout[1]],
        mag: st.mag,
        reserve: st.reserve,
        health: Math.ceil(p.health),
        maxHealth: p.maxHealth,
        armor: Math.ceil(p.armor),
        maxArmor: p.maxArmor,
        alive: p.alive,
        downed: p.downed,
        respawnTimer: Math.max(0, p.respawnTimer),
        reviveProgress: p.reviveProgress,
        kills: p.kills,
        upgradeKills: p.upgradeKills,
        deaths: p.deaths,
        headshots: p.headshots,
        score: p.score,
        isReloading: p.isReloading,
        reloadProgress: p.isReloading ? 1 - Math.max(0, p.reloadTimer / p.reloadDuration) : 0,
      };
    });
  }

  public getSnapshot(): NetStateSnapshot {
    const enemies: NetEnemyState[] = this.enemies.map((e) => ({
      id: e.id,
      type: e.type,
      x: e.x,
      y: e.y,
      z: e.z,
      yaw: e.yaw,
      hp: Math.max(0, Math.ceil(e.hp)),
      maxHp: e.maxHp,
      moving: e.moving,
      windingUp: e.windupTimer > 0,
    }));

    const pickups: NetPickupState[] = this.pickups.map((pk) => ({
      id: pk.id,
      kind: pk.kind,
      x: pk.x,
      y: pk.y,
      z: pk.z,
    }));

    return {
      tick: this.tickCount,
      mode: this.mode,
      matchType: this.matchType,
      wave: this.wave,
      enemiesRemaining: this.enemies.length + this.waveQueue.length,
      players: this.getSerializedPlayers(),
      enemies,
      pickups,
    };
  }
}
