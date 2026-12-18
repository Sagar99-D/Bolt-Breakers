export type GamePhase =
  | 'menu'
  | 'mode_select'
  | 'loadout_select'
  | 'mp_menu'
  | 'mp_lobby'
  | 'playing'
  | 'paused'
  | 'gameover';

export type GameMode = 'gun_upgrade' | 'free_loadout';
export type MatchType = 'coop' | 'deathmatch';
export type DifficultyLevel = 'easy' | 'normal' | 'hard';
export type MapId = 'foundry' | 'cargo_depot';

export interface MapSpec {
  id: MapId;
  name: string;
  tagline: string;
  description: string;
}

export const MAP_ORDER: MapId[] = ['foundry', 'cargo_depot'];

export const MAP_SPECS: Record<MapId, MapSpec> = {
  foundry: {
    id: 'foundry',
    name: 'IRON FOUNDRY',
    tagline: 'TWILIGHT COURTYARD',
    description:
      'Industrial steelworks arena with a raised central command deck, corner floodlights, and flanking sniper balconies.',
  },
  cargo_depot: {
    id: 'cargo_depot',
    name: 'ORBITAL CARGO',
    tagline: 'HARBOR FREIGHT YARD',
    description:
      'Split-level shipping depot featuring a walkable overhead skybridge, underpass tunnel, and staggered container lanes.',
  },
};

export interface DifficultySpec {
  id: DifficultyLevel;
  label: string;
  tagline: string;
  description: string;
  enemyHpMult: number;
  enemyDamageMult: number;
  enemySpeedMult: number;
  enemyFireRateMult: number;
  waveCountDelta: number;
  startArmor: number;
  scoreMult: number;
}

export const DIFFICULTY_ORDER: DifficultyLevel[] = ['easy', 'normal', 'hard'];

export const DIFFICULTY_SPECS: Record<DifficultyLevel, DifficultySpec> = {
  easy: {
    id: 'easy',
    label: 'EASY',
    tagline: 'RECON PATROL',
    description: 'Lighter bot armor, slower movement, and reduced incoming damage.',
    enemyHpMult: 0.72,
    enemyDamageMult: 0.65,
    enemySpeedMult: 0.85,
    enemyFireRateMult: 0.8,
    waveCountDelta: -2,
    startArmor: 75,
    scoreMult: 0.8,
  },
  normal: {
    id: 'normal',
    label: 'NORMAL',
    tagline: 'STANDARD OPS',
    description: 'Balanced tactical combat with standard robot speed and firepower.',
    enemyHpMult: 1.0,
    enemyDamageMult: 1.0,
    enemySpeedMult: 1.0,
    enemyFireRateMult: 1.0,
    waveCountDelta: 0,
    startArmor: 50,
    scoreMult: 1.0,
  },
  hard: {
    id: 'hard',
    label: 'HARD',
    tagline: 'OMEGA ASSAULT',
    description: 'Faster, heavily armored bots with relentless fire (+50% score bonus).',
    enemyHpMult: 1.38,
    enemyDamageMult: 1.45,
    enemySpeedMult: 1.18,
    enemyFireRateMult: 1.28,
    waveCountDelta: 3,
    startArmor: 25,
    scoreMult: 1.5,
  },
};

export type WeaponId = 'pistol' | 'shotgun' | 'rifle' | 'lmg' | 'sniper';

export interface WeaponSpec {
  id: WeaponId;
  slot: number;
  name: string;
  shortName: string;
  roleTag: string;
  accuracyPct: number;
  magSize: number;
  startReserve: number; // -1 for unlimited
  maxReserve: number;
  damage: number;
  pellets: number;
  fireRate: number; // shots per second
  automatic: boolean;
  reloadTime: number; // seconds
  baseSpread: number; // radians
  adsSpread: number;
  moveSpreadBonus: number;
  recoilPitch: number;
  recoilYaw: number;
  adsFov: number;
  moveSpeedMult: number;
  range: number;
  tracerColor: number;
}

export const WEAPON_ORDER: WeaponId[] = ['pistol', 'shotgun', 'rifle', 'lmg', 'sniper'];

export interface UpgradeTier {
  weapon: WeaponId;
  killsRequired: number;
}

export const GUN_UPGRADE_TIERS: UpgradeTier[] = [
  { weapon: 'pistol', killsRequired: 0 },
  { weapon: 'shotgun', killsRequired: 5 },
  { weapon: 'rifle', killsRequired: 12 },
  { weapon: 'lmg', killsRequired: 22 },
  { weapon: 'sniper', killsRequired: 35 },
];

export const DEATHMATCH_WIN_KILLS = 40;

export const GRENADE_SPEC = {
  startCount: 2,
  maxCount: 3,
  cooldown: 0.9,
  fuseTime: 1.5,
  radius: 7.0,
  innerRadius: 1.8,
  maxDamage: 165,
  minDamage: 32,
  throwSpeed: 16,
  throwUp: 3.8,
  gravity: 24,
  bounceRestitution: 0.42,
  ballRadius: 0.13,
} as const;

export const WEAPON_SPECS: Record<WeaponId, WeaponSpec> = {
  pistol: {
    id: 'pistol',
    slot: 1,
    name: 'VX-9 SIDEARM',
    shortName: 'PISTOL',
    roleTag: 'Accurate · Unlimited Ammo',
    accuracyPct: 92,
    magSize: 12,
    startReserve: -1,
    maxReserve: -1,
    damage: 28,
    pellets: 1,
    fireRate: 5.5,
    automatic: false,
    reloadTime: 1.15,
    baseSpread: 0.012,
    adsSpread: 0.003,
    moveSpreadBonus: 0.014,
    recoilPitch: 0.024,
    recoilYaw: 0.008,
    adsFov: 62,
    moveSpeedMult: 1.0,
    range: 120,
    tracerColor: 0xfbbf24,
  },
  shotgun: {
    id: 'shotgun',
    slot: 2,
    name: 'M84 BREACHER',
    shortName: 'SHOTGUN',
    roleTag: '8 Pellets · Close Quarters',
    accuracyPct: 48,
    magSize: 6,
    startReserve: 30,
    maxReserve: 48,
    damage: 17,
    pellets: 8,
    fireRate: 1.15,
    automatic: false,
    reloadTime: 2.35,
    baseSpread: 0.078,
    adsSpread: 0.052,
    moveSpreadBonus: 0.02,
    recoilPitch: 0.075,
    recoilYaw: 0.022,
    adsFov: 60,
    moveSpeedMult: 0.96,
    range: 46,
    tracerColor: 0xf97316,
  },
  rifle: {
    id: 'rifle',
    slot: 3,
    name: 'AR-47 VANGUARD',
    shortName: 'ASSAULT RIFLE',
    roleTag: 'Full Auto · All Ranges',
    accuracyPct: 84,
    magSize: 30,
    startReserve: 150,
    maxReserve: 210,
    damage: 24,
    pellets: 1,
    fireRate: 9.5,
    automatic: true,
    reloadTime: 1.65,
    baseSpread: 0.022,
    adsSpread: 0.005,
    moveSpreadBonus: 0.022,
    recoilPitch: 0.022,
    recoilYaw: 0.012,
    adsFov: 54,
    moveSpeedMult: 0.95,
    range: 150,
    tracerColor: 0xfde047,
  },
  lmg: {
    id: 'lmg',
    slot: 4,
    name: 'M240 VULCAN LMG',
    shortName: 'MACHINE GUN',
    roleTag: 'High RoF · Heavy Weight',
    accuracyPct: 68,
    magSize: 100,
    startReserve: 200,
    maxReserve: 300,
    damage: 21,
    pellets: 1,
    fireRate: 13.5,
    automatic: true,
    reloadTime: 3.1,
    baseSpread: 0.044,
    adsSpread: 0.018,
    moveSpreadBonus: 0.032,
    recoilPitch: 0.03,
    recoilYaw: 0.024,
    adsFov: 58,
    moveSpeedMult: 0.74,
    range: 140,
    tracerColor: 0xf59e0b,
  },
  sniper: {
    id: 'sniper',
    slot: 5,
    name: 'SR-99 LONGSHOT',
    shortName: 'SNIPER RIFLE',
    roleTag: 'Zoom Scope · Extreme Damage',
    accuracyPct: 99,
    magSize: 5,
    startReserve: 25,
    maxReserve: 35,
    damage: 120,
    pellets: 1,
    fireRate: 0.8,
    automatic: false,
    reloadTime: 2.2,
    baseSpread: 0.048,
    adsSpread: 0.0004,
    moveSpreadBonus: 0.04,
    recoilPitch: 0.095,
    recoilYaw: 0.015,
    adsFov: 22,
    moveSpeedMult: 0.9,
    range: 240,
    tracerColor: 0x38bdf8,
  },
};

export type EnemyType = 'normal' | 'fast' | 'heavy';

export interface EnemySpec {
  type: EnemyType;
  label: string;
  maxHp: number;
  speed: number;
  damage: number;
  attackRate: number;
  attackRange: number;
  ranged: boolean;
  score: number;
  scale: number;
  hitboxRadius: number;
  height: number;
}

export const ENEMY_SPECS: Record<EnemyType, EnemySpec> = {
  normal: {
    type: 'normal',
    label: 'ENFORCER MK-II',
    maxHp: 90,
    speed: 5.2,
    damage: 11,
    attackRate: 1.15,
    attackRange: 22,
    ranged: true,
    score: 100,
    scale: 1.0,
    hitboxRadius: 0.55,
    height: 1.95,
  },
  fast: {
    type: 'fast',
    label: 'STALKER DRONE',
    maxHp: 50,
    speed: 9.2,
    damage: 14,
    attackRate: 0.85,
    attackRange: 2.4,
    ranged: false,
    score: 125,
    scale: 0.88,
    hitboxRadius: 0.48,
    height: 1.65,
  },
  heavy: {
    type: 'heavy',
    label: 'GOLIATH UNIT',
    maxHp: 260,
    speed: 3.1,
    damage: 18,
    attackRate: 1.5,
    attackRange: 26,
    ranged: true,
    score: 250,
    scale: 1.28,
    hitboxRadius: 0.82,
    height: 2.45,
  },
};

export interface WeaponSlotHud {
  id: WeaponId;
  slot: number;
  shortName: string;
  name: string;
  unlocked: boolean;
  mag: number;
  magSize: number;
  reserve: number; // -1 unlimited
}

export interface UpgradeProgressHud {
  currentWeapon: WeaponId;
  nextWeapon: WeaponId | null;
  kills: number;
  prevThreshold: number;
  nextThreshold: number | null;
}

export interface EnemyHealthBarHud {
  id: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  type: EnemyType;
  label: string;
  distance: number;
}

export interface RemotePlayerLabelHud {
  id: string;
  name: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  downed: boolean;
  alive: boolean;
  reviveProgress: number;
  distance: number;
}

export interface GameSettings {
  sensitivity: number;
  volume: number;
  mobileControls: 'auto' | 'on' | 'off';
  mobileAutoFire: boolean;
}

// --- Multiplayer Protocol Types ---

export interface LobbyPlayerInfo {
  id: string;
  name: string;
  isHost: boolean;
  slotIndex: number;
  loadout: [WeaponId, WeaponId];
}

export interface LobbyRoomState {
  code: string;
  hostId: string;
  status: 'lobby' | 'playing' | 'ended';
  mode: GameMode;
  matchType: MatchType;
  mapId: MapId;
  players: LobbyPlayerInfo[];
}

export interface NetPlayerState {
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
  mag: number;
  reserve: number;
  health: number;
  maxHealth: number;
  armor: number;
  maxArmor: number;
  alive: boolean;
  downed: boolean;
  respawnTimer: number;
  reviveProgress: number;
  kills: number;
  upgradeKills: number;
  deaths: number;
  headshots: number;
  score: number;
  isReloading: boolean;
  reloadProgress: number;
  grenades: number;
  maxGrenades: number;
  crouching: boolean;
  lean: number;
}

export interface NetEnemyState {
  id: number;
  type: EnemyType;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  moving: boolean;
  windingUp: boolean;
}

export interface NetPickupState {
  id: number;
  kind: 'health' | 'armor' | 'ammo';
  x: number;
  y: number;
  z: number;
}

export interface NetGrenadeState {
  id: number;
  ownerId: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  fuseRemaining: number;
}

export interface NetGrenadeExplodeEvent {
  id: number;
  ownerId: string;
  x: number;
  y: number;
  z: number;
}

export interface NetStateSnapshot {
  tick: number;
  mode: GameMode;
  matchType: MatchType;
  mapId: MapId;
  wave: number;
  enemiesRemaining: number;
  players: NetPlayerState[];
  enemies: NetEnemyState[];
  pickups: NetPickupState[];
  grenades: NetGrenadeState[];
}

export interface NetShotEvent {
  shooterId: string;
  weaponId: WeaponId;
  tracers: Array<{
    sx: number;
    sy: number;
    sz: number;
    ex: number;
    ey: number;
    ez: number;
    hitType: 'none' | 'world' | 'body' | 'head';
  }>;
}

export interface NetEnemyAttackEvent {
  enemyId: number;
  enemyType: EnemyType;
  ox: number;
  oy: number;
  oz: number;
  tx: number;
  ty: number;
  tz: number;
  ranged: boolean;
}

export interface NetMatchEndPayload {
  reason: 'victory' | 'team_wiped';
  winnerName: string | null;
  winnerId: string | null;
  matchType: MatchType;
  mode: GameMode;
  mapId: MapId;
  wave: number;
  scoreboard: NetPlayerState[];
}

export interface HudSnapshot {
  phase: GamePhase;
  isMultiplayer: boolean;
  roomCode: string | null;
  matchType: MatchType;
  mode: GameMode;
  mapId: MapId;
  difficulty: DifficultyLevel;
  loadout: [WeaponId, WeaponId];
  canResumeMatch: boolean;
  health: number;
  maxHealth: number;
  armor: number;
  maxArmor: number;
  alive: boolean;
  downed: boolean;
  respawnTimer: number;
  reviveTargetName: string | null;
  reviveProgress: number;
  score: number;
  highScore: number;
  kills: number;
  deaths: number;
  headshots: number;
  wave: number;
  enemiesRemaining: number;
  waveBanner: string | null;
  unlockBanner: string | null;
  pickupNotice: string | null;
  activeWeapon: WeaponId;
  weapons: WeaponSlotHud[];
  upgradeProgress: UpgradeProgressHud;
  isReloading: boolean;
  reloadProgress: number;
  isAiming: boolean;
  isSniperScoped: boolean;
  crosshairSpreadPx: number;
  hitMarker: 'none' | 'body' | 'head';
  damageFlash: number;
  pointerLocked: boolean;
  enemyBars: EnemyHealthBarHud[];
  remoteLabels: RemotePlayerLabelHud[];
  scoreboard: NetPlayerState[];
  matchWinner: NetMatchEndPayload | null;
  grenades: number;
  maxGrenades: number;
  grenadeCooldown: number;
  crouching: boolean;
  lean: number;
  touchActive: boolean;
  autoFire: boolean;
  sprintLocked: boolean;
}
