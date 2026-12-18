import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ArenaData, buildArena } from './arena';
import { getMapLayout } from './arenaLayout';
import { SoundEngine } from './audio';
import { EnemyInstance, EnemyManager } from './enemies';
import { computeGrenadeSplashDamage } from './grenadePhysics';
import { GrenadeManager } from './grenades';
import { MultiplayerClient, ServerProbeResult } from './netClient';
import { PickupKind, PickupManager } from './pickups';
import { PlayerController, PlayerInputState } from './player';
import { RemotePlayerManager } from './remotePlayers';
import { createProceduralTextures, ProceduralTextureSet } from './textures';
import {
  DIFFICULTY_SPECS,
  DifficultyLevel,
  ENEMY_SPECS,
  EnemyHealthBarHud,
  EnemyType,
  GameMode,
  GamePhase,
  GameSettings,
  GRENADE_SPEC,
  GUN_UPGRADE_TIERS,
  HudSnapshot,
  LobbyRoomState,
  MapId,
  MatchType,
  NetEnemyAttackEvent,
  NetEnemyState,
  NetGrenadeExplodeEvent,
  NetGrenadeState,
  NetMatchEndPayload,
  NetPickupState,
  NetPlayerState,
  NetShotEvent,
  NetStateSnapshot,
  RemotePlayerLabelHud,
  UpgradeProgressHud,
  WEAPON_ORDER,
  WEAPON_SPECS,
  WeaponId,
} from './types';
import { VfxManager } from './vfx';
import { WeaponViewModelManager } from './weapons';

const HIGH_SCORE_KEY = 'iron_sector_highscore_v1';

interface WeaponRuntimeState {
  unlocked: boolean;
  mag: number;
  reserve: number;
}

const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _muzzleWorld = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _spreadRight = new THREE.Vector3();
const _spreadUp = new THREE.Vector3();

export class GameEngine {
  private container: HTMLElement;
  private onHudUpdate: (hud: HudSnapshot) => void;

  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;

  private textures: ProceduralTextureSet;
  private arena: ArenaData;
  private player: PlayerController;
  private weaponsVm: WeaponViewModelManager;
  private enemyMgr: EnemyManager;
  private pickupMgr: PickupManager;
  private grenadeMgr: GrenadeManager;
  private vfx: VfxManager;
  private remotePlayers: RemotePlayerManager;
  private netClient: MultiplayerClient;
  public sound: SoundEngine;

  private raycaster = new THREE.Raycaster();
  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;

  // Game state
  private phase: GamePhase = 'menu';
  private isMultiplayer = false;
  private lobbyState: LobbyRoomState | null = null;
  private onLobbyUpdate: (lobby: LobbyRoomState | null, notice?: string) => void;
  private matchType: MatchType = 'coop';
  private mode: GameMode = 'gun_upgrade';
  private mapId: MapId = 'foundry';
  private difficulty: DifficultyLevel = 'normal';
  private loadout: [WeaponId, WeaponId] = ['rifle', 'shotgun'];
  private pausedMatchActive = false;
  private settings: GameSettings = {
    sensitivity: 1.0,
    volume: 0.7,
    mobileControls: 'auto',
    mobileAutoFire: false,
  };
  private health = 100;
  private maxHealth = 100;
  private armor = 50;
  private maxArmor = 100;
  private score = 0;
  private highScore = 0;
  private kills = 0;
  private deaths = 0;
  private upgradeKills = 0;
  private headshots = 0;

  // Multiplayer runtime state
  private netAlive = true;
  private netDowned = false;
  private netRespawnTimer = 0;
  private netReviveProgress = 0;
  private netEnemiesRemaining = 0;
  private netReloadProgress = 0;
  private netScoreboard: NetPlayerState[] = [];
  private netMatchWinner: NetMatchEndPayload | null = null;
  private latestNetEnemies: NetEnemyState[] = [];
  private latestNetPickups: NetPickupState[] = [];
  private latestNetGrenades: NetGrenadeState[] = [];
  private poseSendAccum = 0;
  private lastServerTick = 0;
  private lastLocalNetFireMs = 0;
  private lastLocalGrenadeThrowMs = 0;
  private wasAlive = true;

  // Grenade state
  private grenades: number = GRENADE_SPEC.startCount;
  private maxGrenades: number = GRENADE_SPEC.maxCount;
  private grenadeCooldown = 0;

  // Wave state
  private wave = 1;
  private waveQueue: EnemyType[] = [];
  private spawnTimer = 0;
  private waveIntermissionTimer = 0;
  private waveBanner: string | null = null;
  private waveBannerTimer = 0;
  private unlockBanner: string | null = null;
  private unlockBannerTimer = 0;
  private pickupNotice: string | null = null;
  private pickupNoticeTimer = 0;

  // Weapon state
  private activeWeapon: WeaponId = 'pistol';
  private weaponStates: Record<WeaponId, WeaponRuntimeState>;
  private fireCooldown = 0;
  private isReloading = false;
  private reloadTimer = 0;
  private reloadDuration = 1;
  private recoilBloom = 0;
  private semiTriggerConsumed = false;

  // Feedback
  private hitMarker: 'none' | 'body' | 'head' = 'none';
  private hitMarkerTimer = 0;
  private damageFlash = 0;
  private hitstopTimer = 0;
  private hudEmitAccum = 0;

  // Input state
  private keys = new Set<string>();
  private jumpJustPressed = false;
  private crouchToggled = false;
  private mouseLeftDown = false;
  private mouseRightDown = false;
  private pointerLocked = false;
  private isTouchDevice = false;
  private touchMoveForward = 0;
  private touchMoveRight = 0;
  private touchSprint = false;
  private touchFireHeld = false;
  private touchAdsToggled = false;
  private touchLean: -1 | 0 | 1 = 0;
  private touchReviveHeld = false;

  constructor(
    container: HTMLElement,
    initialSettings: GameSettings,
    onHudUpdate: (hud: HudSnapshot) => void,
    onLobbyUpdate: (lobby: LobbyRoomState | null, notice?: string) => void
  ) {
    this.container = container;
    this.settings = { ...initialSettings };
    this.onHudUpdate = onHudUpdate;
    this.onLobbyUpdate = onLobbyUpdate;
    this.isTouchDevice =
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0 ||
      (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches);

    try {
      this.highScore = Number(localStorage.getItem(HIGH_SCORE_KEY) || '0') || 0;
    } catch {
      this.highScore = 0;
    }

    this.isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const skyColor = 0x161f2e;
    this.scene.background = new THREE.Color(skyColor);
    this.scene.fog = new THREE.FogExp2(skyColor, 0.0115);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(75, w / h, 0.08, 260);
    this.scene.add(this.camera);

    // 3-point warm/cool industrial lighting
    const hemi = new THREE.HemisphereLight(0x88b4e6, 0x262930, 0.9);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffe6c2, 2.35);
    keyLight.position.set(28, 42, 22);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 5;
    keyLight.shadow.camera.far = 110;
    const d = 42;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.85);
    rimLight.position.set(-28, 18, -26);
    this.scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xffb470, 0.35);
    fillLight.position.set(-24, 14, 24);
    this.scene.add(fillLight);

    // Core subsystems
    this.textures = createProceduralTextures(this.renderer);
    this.arena = buildArena(this.textures);
    this.scene.add(this.arena.group);

    this.player = new PlayerController();
    this.weaponsVm = new WeaponViewModelManager(this.textures);
    this.camera.add(this.weaponsVm.container);
    this.weaponsVm.container.visible = false;

    this.enemyMgr = new EnemyManager(this.scene, this.textures);
    this.pickupMgr = new PickupManager(this.scene);
    this.grenadeMgr = new GrenadeManager(this.scene);
    this.vfx = new VfxManager(this.scene);
    this.remotePlayers = new RemotePlayerManager(this.scene, this.textures);
    this.sound = new SoundEngine();
    this.sound.setVolume(this.settings.volume);

    this.netClient = new MultiplayerClient({
      onLobbyState: (lobby) => {
        this.lobbyState = lobby;
        this.mode = lobby.mode;
        this.matchType = lobby.matchType;
        if (lobby.mapId) {
          this.switchArenaMap(lobby.mapId);
        }
        this.onLobbyUpdate(lobby);
      },
      onNotice: (message) => {
        this.onLobbyUpdate(this.lobbyState, message);
        if (this.phase === 'playing') {
          this.pickupNotice = message.toUpperCase();
          this.pickupNoticeTimer = 2.6;
        }
      },
      onMatchStarted: ({ lobby, snapshot }) => {
        this.startMultiplayerMatch(lobby, snapshot);
      },
      onReturnedLobby: (lobby) => {
        this.lobbyState = lobby;
        this.enemyMgr.clearAll();
        this.pickupMgr.clearAll();
        this.grenadeMgr.clearAll();
        this.latestNetGrenades = [];
        this.vfx.clearAll();
        this.remotePlayers.clearAll();
        this.weaponsVm.container.visible = false;
        this.releasePointerLock();
        this.phase = 'mp_lobby';
        this.onLobbyUpdate(lobby);
        this.emitHud();
      },
      onGameState: (snapshot) => this.applyServerSnapshot(snapshot),
      onShot: (ev) => this.handleNetworkShot(ev),
      onEnemyAttack: (ev) => this.handleNetworkEnemyAttack(ev),
      onGrenadeExplode: (ev) => this.handleNetworkGrenadeExplode(ev),
      onUpgraded: (weapon) => {
        const sp = WEAPON_SPECS[weapon];
        this.activeWeapon = weapon;
        this.weaponsVm.setActiveWeapon(weapon);
        this.sound.playWeaponUnlock();
        this.unlockBanner = 'WEAPON UPGRADED';
        this.unlockBannerTimer = 3.2;
        this.pickupNotice = `EQUIPPED: ${sp.name}`;
        this.pickupNoticeTimer = 2.8;
      },
      onHitFeedback: (hitType, killed) => {
        this.hitMarker = hitType;
        this.hitMarkerTimer = 0.16;
        this.sound.playHitMarker(hitType === 'head');
        if (killed) {
          this.sound.playKillConfirm();
        }
      },
      onDamaged: () => {
        this.damageFlash = 1.0;
        this.player.addShake(0.24);
        this.sound.playPlayerHit();
      },
      onPickup: (kind, notice) => {
        this.sound.playPickup(kind);
        this.pickupNotice = notice;
        this.pickupNoticeTimer = 1.6;
      },
      onBanner: (banner) => {
        this.waveBanner = banner;
        this.waveBannerTimer = 2.6;
        this.sound.playWaveBanner();
      },
      onMatchEnded: (payload) => {
        this.netMatchWinner = payload;
        this.netScoreboard = payload.scoreboard;
        this.phase = 'gameover';
        this.releasePointerLock();
        this.emitHud();
      },
      onDisconnect: (reason) => {
        if (this.isMultiplayer) {
          this.isMultiplayer = false;
          this.lobbyState = null;
          this.enemyMgr.clearAll();
          this.pickupMgr.clearAll();
          this.grenadeMgr.clearAll();
          this.latestNetGrenades = [];
          this.vfx.clearAll();
          this.remotePlayers.clearAll();
          this.weaponsVm.container.visible = false;
          this.releasePointerLock();
          this.phase = 'mp_menu';
          this.onLobbyUpdate(null, reason);
          this.emitHud();
        }
      },
    });

    this.weaponStates = this.createInitialWeaponStates();

    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.26, 0.38, 0.9);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.emitHud();
    this.startLoop();
  }

  private createInitialWeaponStates(): Record<WeaponId, WeaponRuntimeState> {
    return {
      pistol: { unlocked: true, mag: WEAPON_SPECS.pistol.magSize, reserve: -1 },
      shotgun: { unlocked: false, mag: WEAPON_SPECS.shotgun.magSize, reserve: WEAPON_SPECS.shotgun.startReserve },
      rifle: { unlocked: false, mag: WEAPON_SPECS.rifle.magSize, reserve: WEAPON_SPECS.rifle.startReserve },
      lmg: { unlocked: false, mag: WEAPON_SPECS.lmg.magSize, reserve: WEAPON_SPECS.lmg.startReserve },
      sniper: { unlocked: false, mag: WEAPON_SPECS.sniper.magSize, reserve: WEAPON_SPECS.sniper.startReserve },
    };
  }

  private get touchActive(): boolean {
    if (this.settings.mobileControls === 'on') return true;
    if (this.settings.mobileControls === 'off') return false;
    return this.isTouchDevice;
  }

  private resetTouchInputs(): void {
    this.touchMoveForward = 0;
    this.touchMoveRight = 0;
    this.touchSprint = false;
    this.touchFireHeld = false;
    this.touchAdsToggled = false;
    this.touchLean = 0;
    this.touchReviveHeld = false;
  }

  private handleFirstTouch = (): void => {
    if (!this.isTouchDevice) {
      this.isTouchDevice = true;
      this.releasePointerLock();
      this.emitHud();
    }
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('wheel', this.handleWheel, { passive: true });
    window.addEventListener('contextmenu', this.handleContextMenu);
    window.addEventListener('touchstart', this.handleFirstTouch, { passive: true });
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
  }

  private unbindEvents(): void {
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('contextmenu', this.handleContextMenu);
    window.removeEventListener('touchstart', this.handleFirstTouch);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
  }

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(w, h);
    }
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.crouchToggled = false;
    this.mouseLeftDown = false;
    this.mouseRightDown = false;
    this.resetTouchInputs();
  };

  private handleContextMenu = (e: MouseEvent): void => {
    if (this.phase === 'playing') {
      e.preventDefault();
    }
  };

  private handlePointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    if (!this.pointerLocked && this.phase === 'playing' && !this.touchActive) {
      this.pauseGame();
    }
    this.emitHud();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'Tab' && this.phase === 'playing') {
      e.preventDefault();
    }
    if (e.code === 'Escape') {
      if (this.phase === 'playing') {
        this.pauseGame();
      } else if (this.phase === 'paused') {
        this.resumeGame();
      }
      return;
    }

    if (this.phase !== 'playing') return;

    if (!this.keys.has(e.code) && e.code === 'Space') {
      this.jumpJustPressed = true;
    }
    this.keys.add(e.code);

    if (e.code === 'KeyR') {
      if (this.isMultiplayer) {
        this.netClient.sendReload();
      } else {
        this.tryStartReload();
      }
    } else if (e.code === 'KeyC' && !e.repeat) {
      this.crouchToggled = !this.crouchToggled;
    } else if (e.code === 'KeyG' && !e.repeat) {
      this.tryThrowGrenade();
    } else if (this.mode === 'free_loadout') {
      if (e.code === 'Digit1') this.switchWeapon(this.loadout[0]);
      else if (e.code === 'Digit2') this.switchWeapon(this.loadout[1]);
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (this.phase !== 'playing' || !this.pointerLocked) return;
    const fovScale = this.camera.fov / 75;
    this.player.addLookDelta(e.movementX, e.movementY, this.settings.sensitivity, fovScale);
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (this.phase !== 'playing' || this.touchActive) return;

    if (!this.pointerLocked) {
      this.requestPointerLock();
      return;
    }

    if (e.button === 0) {
      this.mouseLeftDown = true;
      this.semiTriggerConsumed = false;
    } else if (e.button === 1) {
      e.preventDefault();
      this.tryThrowGrenade();
    } else if (e.button === 2) {
      this.mouseRightDown = true;
    }
  };

  private handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.mouseLeftDown = false;
      this.semiTriggerConsumed = false;
    } else if (e.button === 2) {
      this.mouseRightDown = false;
    }
  };

  private handleWheel = (_e: WheelEvent): void => {
    if (this.phase !== 'playing') return;
    if (this.mode !== 'free_loadout') return;
    const next = this.activeWeapon === this.loadout[0] ? this.loadout[1] : this.loadout[0];
    this.switchWeapon(next);
  };

  public requestPointerLock(): void {
    if (this.touchActive) return;
    try {
      const el = this.renderer.domElement;
      if (el.requestPointerLock) {
        void Promise.resolve(el.requestPointerLock()).catch(() => {});
      }
    } catch {
      // Safe fallback in sandboxed frames
    }
  }

  public releasePointerLock(): void {
    try {
      if (document.pointerLockElement) {
        document.exitPointerLock();
      }
    } catch {
      // Ignore
    }
  }

  public updateSettings(next: GameSettings): void {
    this.settings = { ...next };
    this.sound.setVolume(next.volume);
    if (!this.touchActive) {
      this.resetTouchInputs();
    } else {
      this.releasePointerLock();
    }
    this.emitHud();
  }

  // --- Mobile Touch Controls API ---

  public setTouchMove(right: number, forward: number, sprint: boolean): void {
    this.touchMoveRight = Math.max(-1, Math.min(1, right));
    this.touchMoveForward = Math.max(-1, Math.min(1, forward));
    this.touchSprint = sprint;
  }

  public addTouchLook(dx: number, dy: number): void {
    if (this.phase !== 'playing') return;
    const fovScale = this.camera.fov / 75;
    this.player.addLookDelta(dx * 2.1, dy * 1.85, this.settings.sensitivity, fovScale);
  }

  public setTouchFire(held: boolean): void {
    this.sound.unlock();
    this.touchFireHeld = held;
    if (!held) {
      this.semiTriggerConsumed = false;
    }
  }

  public toggleTouchAds(): void {
    if (this.phase !== 'playing') return;
    this.sound.unlock();
    this.touchAdsToggled = !this.touchAdsToggled;
    this.emitHud();
  }

  public triggerTouchJump(): void {
    if (this.phase !== 'playing') return;
    this.sound.unlock();
    this.jumpJustPressed = true;
  }

  public toggleTouchCrouch(): void {
    if (this.phase !== 'playing') return;
    this.crouchToggled = !this.crouchToggled;
    this.emitHud();
  }

  public toggleTouchLean(dir: -1 | 1): void {
    if (this.phase !== 'playing') return;
    this.touchLean = this.touchLean === dir ? 0 : dir;
    this.emitHud();
  }

  public triggerTouchReload(): void {
    if (this.phase !== 'playing') return;
    this.sound.unlock();
    this.touchAdsToggled = false;
    if (this.isMultiplayer) {
      this.netClient.sendReload();
    } else {
      this.tryStartReload();
    }
  }

  public triggerTouchGrenade(): void {
    this.sound.unlock();
    this.tryThrowGrenade();
  }

  public setTouchRevive(held: boolean): void {
    this.touchReviveHeld = held;
  }

  public switchWeaponSlot(id: WeaponId): void {
    if (this.phase !== 'playing') return;
    this.sound.unlock();
    this.switchWeapon(id);
  }

  public getLocalPlayerId(): string {
    return this.netClient.id;
  }

  public getMultiplayerServerUrl(): string {
    return this.netClient.getServerUrl();
  }

  public setMultiplayerServerUrl(url: string): { ok: boolean; normalized: string; error?: string } {
    return this.netClient.setServerUrl(url);
  }

  public probeMultiplayerServer(overrideUrl?: string): Promise<ServerProbeResult> {
    return this.netClient.probeServerHealth(overrideUrl);
  }

  public openMultiplayerMenu(): void {
    this.isMultiplayer = false;
    this.pausedMatchActive = false;
    this.phase = 'mp_menu';
    this.releasePointerLock();
    this.emitHud();
  }

  public async createMultiplayerRoom(playerName: string): Promise<{ ok: boolean; error?: string }> {
    this.sound.unlock();
    const res = await this.netClient.createRoom(playerName);
    if (res.ok && res.state) {
      this.isMultiplayer = true;
      this.lobbyState = res.state;
      this.phase = 'mp_lobby';
      this.onLobbyUpdate(res.state);
      this.emitHud();
      return { ok: true };
    }
    return { ok: false, error: res.error ?? 'Failed to create room.' };
  }

  public async joinMultiplayerRoom(
    code: string,
    playerName: string
  ): Promise<{ ok: boolean; error?: string }> {
    this.sound.unlock();
    const res = await this.netClient.joinRoom(code, playerName);
    if (res.ok && res.state) {
      this.isMultiplayer = true;
      this.lobbyState = res.state;
      this.onLobbyUpdate(res.state);
      if (res.snapshot && res.state.status === 'playing') {
        this.startMultiplayerMatch(res.state, res.snapshot);
      } else {
        this.phase = 'mp_lobby';
        this.emitHud();
      }
      return { ok: true };
    }
    return { ok: false, error: res.error ?? 'Failed to join room.' };
  }

  public setMultiplayerConfig(mode: GameMode, matchType: MatchType, mapId: MapId): void {
    this.netClient.setRoomConfig(mode, matchType, mapId);
  }

  public setMultiplayerLoadout(loadout: [WeaponId, WeaponId]): void {
    this.loadout = [loadout[0], loadout[1]];
    this.netClient.setLoadout(loadout);
  }

  public startMultiplayerRoomMatch(): void {
    this.sound.unlock();
    this.netClient.startMatch();
  }

  public returnMultiplayerToLobby(): void {
    this.netClient.returnToLobby();
  }

  public leaveMultiplayerRoom(): void {
    this.netClient.leaveRoom();
    this.isMultiplayer = false;
    this.lobbyState = null;
    this.enemyMgr.clearAll();
    this.pickupMgr.clearAll();
    this.grenadeMgr.clearAll();
    this.latestNetGrenades = [];
    this.vfx.clearAll();
    this.remotePlayers.clearAll();
    this.weaponsVm.container.visible = false;
    this.releasePointerLock();
    this.phase = 'mp_menu';
    this.onLobbyUpdate(null);
    this.emitHud();
  }

  private startMultiplayerMatch(lobby: LobbyRoomState, snapshot: NetStateSnapshot): void {
    this.sound.unlock();
    this.isMultiplayer = true;
    this.lobbyState = lobby;
    this.mode = snapshot.mode;
    this.matchType = snapshot.matchType;
    this.switchArenaMap(snapshot.mapId ?? lobby.mapId ?? 'foundry');
    this.netMatchWinner = null;

    this.enemyMgr.clearAll();
    this.pickupMgr.clearAll();
    this.grenadeMgr.clearAll();
    this.latestNetGrenades = [];
    this.vfx.clearAll();
    this.remotePlayers.clearAll();
    this.player.reset(getMapLayout(this.mapId).coopPlayerSpawns[0]);

    const me = snapshot.players.find((p) => p.id === this.netClient.id);
    if (me) {
      this.player.position.set(me.x, me.y, me.z);
      this.loadout = [me.loadout[0], me.loadout[1]];
      this.activeWeapon = me.activeWeapon;
      this.weaponsVm.setActiveWeapon(me.activeWeapon);
    }

    this.weaponsVm.container.visible = true;
    this.isReloading = false;
    this.fireCooldown = 0;
    this.grenades = GRENADE_SPEC.startCount;
    this.maxGrenades = GRENADE_SPEC.maxCount;
    this.grenadeCooldown = 0;
    this.recoilBloom = 0;
    this.damageFlash = 0;
    this.hitMarker = 'none';
    this.unlockBanner = null;
    this.pickupNotice = null;
    this.keys.clear();
    this.crouchToggled = false;
    this.mouseLeftDown = false;
    this.mouseRightDown = false;
    this.resetTouchInputs();
    this.wasAlive = true;
    this.lastServerTick = snapshot.tick;
    this.lastLocalNetFireMs = 0;
    this.lastLocalGrenadeThrowMs = 0;

    this.phase = 'playing';
    this.applyServerSnapshot(snapshot);
    this.requestPointerLock();
    this.emitHud();
  }

  private applyServerSnapshot(snapshot: NetStateSnapshot): void {
    this.lastServerTick = snapshot.tick;
    this.wave = snapshot.wave;
    this.mode = snapshot.mode;
    this.matchType = snapshot.matchType;
    if (snapshot.mapId && snapshot.mapId !== this.arena.mapId) {
      this.switchArenaMap(snapshot.mapId);
    }
    this.netEnemiesRemaining = snapshot.enemiesRemaining;
    this.latestNetEnemies = snapshot.enemies;
    this.latestNetPickups = snapshot.pickups;
    this.latestNetGrenades = snapshot.grenades ?? [];
    this.netScoreboard = snapshot.players;

    this.remotePlayers.syncStates(snapshot.players, this.netClient.id);

    const me = snapshot.players.find((p) => p.id === this.netClient.id);
    if (me) {
      if (!this.wasAlive && me.alive) {
        // Respawned in Deathmatch
        this.player.position.set(me.x, me.y, me.z);
        this.player.velocity.set(0, 0, 0);
        this.crouchToggled = false;
        this.resetTouchInputs();
        this.player.isCrouching = false;
        this.player.leanAmount = 0;
        this.player.safeLeanOffset = 0;
      }
      this.wasAlive = me.alive;

      this.health = me.health;
      this.armor = me.armor;
      this.netAlive = me.alive;
      this.netDowned = me.downed;
      this.netRespawnTimer = me.respawnTimer;
      this.netReviveProgress = me.reviveProgress;
      this.kills = me.kills;
      this.upgradeKills = me.upgradeKills;
      this.deaths = me.deaths;
      this.headshots = me.headshots;
      this.score = me.score;
      this.isReloading = me.isReloading;
      this.netReloadProgress = me.reloadProgress;

      const switchedWeapon = this.activeWeapon !== me.activeWeapon;
      if (switchedWeapon) {
        this.activeWeapon = me.activeWeapon;
        this.weaponsVm.setActiveWeapon(me.activeWeapon);
      }
      const firedRecently = performance.now() - this.lastLocalNetFireMs < 140;
      if (
        switchedWeapon ||
        me.isReloading ||
        !firedRecently ||
        me.mag <= this.weaponStates[me.activeWeapon].mag
      ) {
        this.weaponStates[me.activeWeapon].mag = me.mag;
      }
      this.weaponStates[me.activeWeapon].reserve = me.reserve;
      this.loadout = [me.loadout[0], me.loadout[1]];

      const threwRecently = performance.now() - this.lastLocalGrenadeThrowMs < 180;
      if (!threwRecently || me.grenades <= this.grenades) {
        this.grenades = me.grenades;
      }
      this.maxGrenades = me.maxGrenades;
    }
  }

  private handleNetworkShot(ev: NetShotEvent): void {
    const spec = WEAPON_SPECS[ev.weaponId];
    const isLocal = ev.shooterId === this.netClient.id;
    if (!isLocal) {
      this.sound.playShot(ev.weaponId);
      this.remotePlayers.triggerShotFlash(ev.shooterId);
    } else {
      this.weaponsVm.getMuzzleWorldPosition(_muzzleWorld);
    }

    for (const tr of ev.tracers) {
      const start =
        isLocal && !(this.activeWeapon === 'sniper' && (this.mouseRightDown || this.touchAdsToggled))
          ? _muzzleWorld.clone()
          : new THREE.Vector3(tr.sx, tr.sy, tr.sz);
      const end = new THREE.Vector3(tr.ex, tr.ey, tr.ez);
      this.vfx.spawnTracer(start, end, spec.tracerColor);
      if (tr.hitType !== 'none') {
        this.vfx.spawnImpactSparks(end, tr.hitType === 'head' ? 6 : 3, false);
      }
    }
  }

  private handleNetworkEnemyAttack(ev: NetEnemyAttackEvent): void {
    if (ev.ranged) {
      this.sound.playEnemyShot(ev.enemyType);
      const projSpeed = ev.enemyType === 'heavy' ? 22 : 27;
      this.vfx.spawnEnemyProjectile(
        new THREE.Vector3(ev.ox, ev.oy, ev.oz),
        new THREE.Vector3(ev.tx, ev.ty, ev.tz),
        projSpeed,
        0,
        ev.enemyType === 'heavy'
      );
    }
  }

  private handleNetworkGrenadeExplode(ev: NetGrenadeExplodeEvent): void {
    this.triggerExplosionEffects(new THREE.Vector3(ev.x, ev.y, ev.z));
  }

  public openModeSelect(): void {
    this.isMultiplayer = false;
    this.pausedMatchActive = false;
    this.phase = 'mode_select';
    this.releasePointerLock();
    this.emitHud();
  }

  public setDifficulty(diff: DifficultyLevel): void {
    this.difficulty = diff;
    this.emitHud();
  }

  public setMap(mapId: MapId): void {
    this.switchArenaMap(mapId);
    this.emitHud();
  }

  private switchArenaMap(nextMapId: MapId): void {
    this.mapId = nextMapId;
    if (this.arena.mapId === nextMapId) return;

    this.scene.remove(this.arena.group);
    this.arena.dispose();
    this.arena = buildArena(this.textures, nextMapId);
    this.scene.add(this.arena.group);

    const skyColor = nextMapId === 'cargo_depot' ? 0x10202b : 0x161f2e;
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.setHex(skyColor);
    }
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setHex(skyColor);
    }
  }

  public selectMode(mode: GameMode): void {
    this.isMultiplayer = false;
    this.mode = mode;
    if (mode === 'gun_upgrade') {
      this.startNewGame('gun_upgrade');
    } else {
      this.pausedMatchActive = false;
      this.phase = 'loadout_select';
      this.emitHud();
    }
  }

  public openLoadoutSelect(fromPause: boolean): void {
    this.pausedMatchActive = fromPause;
    this.phase = 'loadout_select';
    this.releasePointerLock();
    this.emitHud();
  }

  public confirmLoadout(guns: [WeaponId, WeaponId]): void {
    this.loadout = [guns[0], guns[1]];
    this.mode = 'free_loadout';

    if (this.isMultiplayer) {
      this.netClient.setLoadout(this.loadout);
      if (this.pausedMatchActive) {
        this.pausedMatchActive = false;
        this.phase = 'playing';
        this.requestPointerLock();
        this.emitHud();
      }
      return;
    }

    if (this.pausedMatchActive) {
      this.pausedMatchActive = false;
      for (const id of WEAPON_ORDER) {
        const isSelected = id === guns[0] || id === guns[1];
        const sp = WEAPON_SPECS[id];
        if (isSelected) {
          this.weaponStates[id] = {
            unlocked: true,
            mag: sp.magSize,
            reserve: sp.maxReserve > 0 ? sp.maxReserve : -1,
          };
        } else {
          this.weaponStates[id].unlocked = false;
        }
      }
      if (this.activeWeapon !== guns[0] && this.activeWeapon !== guns[1]) {
        this.activeWeapon = guns[0];
        this.weaponsVm.setActiveWeapon(guns[0]);
      }
      this.isReloading = false;
      this.reloadTimer = 0;
      this.sound.unlock();
      this.phase = 'playing';
      this.requestPointerLock();
      this.emitHud();
      return;
    }

    this.startNewGame('free_loadout', this.loadout);
  }

  public startNewGame(overrideMode?: GameMode, overrideLoadout?: [WeaponId, WeaponId]): void {
    this.isMultiplayer = false;
    this.matchType = 'coop';
    this.netMatchWinner = null;
    this.netScoreboard = [];
    this.remotePlayers.clearAll();
    if (overrideMode) this.mode = overrideMode;
    if (overrideLoadout) this.loadout = [overrideLoadout[0], overrideLoadout[1]];
    this.pausedMatchActive = false;

    this.sound.unlock();
    this.switchArenaMap(this.mapId);
    this.enemyMgr.clearAll();
    this.pickupMgr.clearAll();
    this.grenadeMgr.clearAll();
    this.vfx.clearAll();
    this.player.reset(getMapLayout(this.mapId).coopPlayerSpawns[0]);

    const diffSpec = DIFFICULTY_SPECS[this.difficulty];
    this.health = this.maxHealth;
    this.armor = diffSpec.startArmor;
    this.score = 0;
    this.kills = 0;
    this.headshots = 0;
    this.wave = 1;
    this.grenades = GRENADE_SPEC.startCount;
    this.maxGrenades = GRENADE_SPEC.maxCount;
    this.grenadeCooldown = 0;
    this.weaponStates = this.createInitialWeaponStates();

    if (this.mode === 'free_loadout') {
      const [g1, g2] = this.loadout;
      for (const id of WEAPON_ORDER) {
        const sp = WEAPON_SPECS[id];
        const isPicked = id === g1 || id === g2;
        this.weaponStates[id] = {
          unlocked: isPicked,
          mag: sp.magSize,
          reserve: sp.maxReserve > 0 ? sp.maxReserve : -1,
        };
      }
      this.activeWeapon = g1;
      this.weaponsVm.setActiveWeapon(g1);
    } else {
      this.activeWeapon = 'pistol';
      this.weaponsVm.setActiveWeapon('pistol');
    }

    this.weaponsVm.container.visible = true;

    this.isReloading = false;
    this.fireCooldown = 0;
    this.recoilBloom = 0;
    this.damageFlash = 0;
    this.hitMarker = 'none';
    this.unlockBanner = null;
    this.pickupNotice = null;
    this.keys.clear();
    this.crouchToggled = false;
    this.mouseLeftDown = false;
    this.mouseRightDown = false;
    this.resetTouchInputs();

    this.phase = 'playing';
    this.startWave(1);
    this.requestPointerLock();
    this.emitHud();
  }

  public pauseGame(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.keys.clear();
    this.mouseLeftDown = false;
    this.mouseRightDown = false;
    this.resetTouchInputs();
    this.releasePointerLock();
    this.emitHud();
  }

  public resumeGame(): void {
    if (this.phase !== 'paused') return;
    this.pausedMatchActive = false;
    this.sound.unlock();
    this.phase = 'playing';
    this.requestPointerLock();
    this.emitHud();
  }

  public quitToMenu(): void {
    this.pausedMatchActive = false;
    this.crouchToggled = false;
    this.resetTouchInputs();
    this.phase = 'menu';
    this.enemyMgr.clearAll();
    this.pickupMgr.clearAll();
    this.grenadeMgr.clearAll();
    this.vfx.clearAll();
    this.weaponsVm.container.visible = false;
    this.releasePointerLock();
    this.emitHud();
  }

  private startWave(waveNum: number): void {
    this.wave = waveNum;
    const diff = DIFFICULTY_SPECS[this.difficulty];
    const totalCount = Math.max(4, 5 + waveNum * 3 + diff.waveCountDelta);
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
    this.spawnTimer = 0.4;
    this.waveBanner = `WAVE ${waveNum} INCOMING`;
    this.waveBannerTimer = 2.6;
    this.sound.playWaveBanner();
  }

  private onWaveCleared(): void {
    const cleared = this.wave;
    const bonus = Math.round(cleared * 150 * DIFFICULTY_SPECS[this.difficulty].scoreMult);
    this.score += bonus;
    this.grenades = Math.min(this.maxGrenades, this.grenades + 1);
    if (this.score > this.highScore) {
      this.highScore = this.score;
      try {
        localStorage.setItem(HIGH_SCORE_KEY, String(this.highScore));
      } catch {
        // ignore storage failure
      }
    }

    this.waveIntermissionTimer = 2.8;
    this.waveBanner = `WAVE ${cleared} CLEARED  +${bonus}`;
    this.waveBannerTimer = 2.4;
  }

  private switchWeapon(id: WeaponId): void {
    if (this.isMultiplayer) {
      if (this.mode !== 'free_loadout' || !this.loadout.includes(id) || this.activeWeapon === id) {
        return;
      }
      this.activeWeapon = id;
      this.isReloading = false;
      this.recoilBloom = 0;
      this.weaponsVm.setActiveWeapon(id);
      this.sound.playSwitch();
      this.netClient.sendSwitch(id);
      this.emitHud();
      return;
    }

    if (!this.weaponStates[id].unlocked || this.activeWeapon === id) return;
    this.activeWeapon = id;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.recoilBloom = 0;
    this.weaponsVm.setActiveWeapon(id);
    this.sound.playSwitch();
    this.emitHud();
  }

  private tryStartReload(): void {
    if (this.isReloading) return;
    const spec = WEAPON_SPECS[this.activeWeapon];
    const state = this.weaponStates[this.activeWeapon];
    if (state.mag >= spec.magSize) return;
    if (state.reserve === 0) return;

    this.touchAdsToggled = false;
    this.isReloading = true;
    this.reloadDuration = spec.reloadTime;
    this.reloadTimer = spec.reloadTime;
    this.sound.playReload(this.activeWeapon);
  }

  private finishReload(): void {
    const spec = WEAPON_SPECS[this.activeWeapon];
    const state = this.weaponStates[this.activeWeapon];
    if (state.reserve < 0) {
      state.mag = spec.magSize;
    } else {
      const needed = spec.magSize - state.mag;
      const take = Math.min(needed, state.reserve);
      state.mag += take;
      state.reserve -= take;
    }
    this.isReloading = false;
    this.reloadTimer = 0;
  }

  private tryThrowGrenade(): void {
    if (this.phase !== 'playing' || (!this.pointerLocked && !this.touchActive)) return;
    if (this.grenades <= 0 || this.grenadeCooldown > 0) return;
    if (this.isMultiplayer && (!this.netAlive || this.netDowned)) return;

    const camForward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion).normalize();
    const throwOrigin = this.camera.position
      .clone()
      .addScaledVector(camForward, 0.45)
      .addScaledVector(camRight, 0.14)
      .add(new THREE.Vector3(0, -0.08, 0));

    this.grenades = Math.max(0, this.grenades - 1);
    this.grenadeCooldown = GRENADE_SPEC.cooldown;
    this.sound.playGrenadePin();
    this.player.addRecoil(0.018, -0.008);

    if (this.isMultiplayer) {
      this.lastLocalGrenadeThrowMs = performance.now();
      const pos = this.player.position;
      this.poseSendAccum = 0;
      this.netClient.sendPose(
        pos.x,
        pos.y,
        pos.z,
        this.player.yaw,
        this.player.pitch,
        this.hasReviveTargetInRange() && (this.keys.has('KeyE') || this.touchReviveHeld),
        true,
        this.player.isCrouching,
        this.player.leanAmount
      );
      this.netClient.sendGrenade(
        this.camera.position.x,
        this.camera.position.y,
        this.camera.position.z,
        camForward.x,
        camForward.y,
        camForward.z
      );
    } else {
      this.grenadeMgr.spawnLocal(
        throwOrigin.x,
        throwOrigin.y,
        throwOrigin.z,
        camForward.x * GRENADE_SPEC.throwSpeed,
        camForward.y * GRENADE_SPEC.throwSpeed + GRENADE_SPEC.throwUp,
        camForward.z * GRENADE_SPEC.throwSpeed
      );
    }
    this.emitHud();
  }

  private triggerExplosionEffects(pos: THREE.Vector3): void {
    this.vfx.spawnExplosion(pos);
    const dist = pos.distanceTo(this.player.position);
    const distFactor = Math.max(0.18, 1 - dist / 42);
    this.sound.playGrenadeExplosion(distFactor);
    if (dist < 14) {
      this.player.addShake(Math.max(0.08, (1 - dist / 14) * 0.45));
    }
  }

  private handleLocalGrenadeDetonate = (pos: THREE.Vector3): void => {
    this.triggerExplosionEffects(pos);

    const victims = [...this.enemyMgr.enemies];
    let hitAny = false;
    let killedAny = false;

    for (const enemy of victims) {
      const dmg = computeGrenadeSplashDamage(
        pos.x,
        pos.y,
        pos.z,
        enemy.group.position.x,
        enemy.group.position.y + enemy.spec.height * 0.52,
        enemy.group.position.z,
        this.mapId
      );
      if (dmg <= 0) continue;
      hitAny = true;
      const killed = this.enemyMgr.damageEnemy(enemy, dmg);
      if (killed) {
        killedAny = true;
        this.handleEnemyKilled(enemy, false);
      }
    }

    if (hitAny) {
      this.hitMarker = 'body';
      this.hitMarkerTimer = 0.18;
      this.sound.playHitMarker(false);
    }
    if (killedAny) {
      this.sound.playKillConfirm();
      this.hitstopTimer = 0.03;
    }
  };

  private fireActiveWeapon(): void {
    const spec = WEAPON_SPECS[this.activeWeapon];
    const state = this.weaponStates[this.activeWeapon];

    if (this.isReloading) return;
    if (state.mag <= 0) {
      this.sound.playEmptyClick();
      this.fireCooldown = 0.25;
      if (this.isMultiplayer) {
        this.netClient.sendReload();
      } else {
        this.tryStartReload();
      }
      return;
    }

    if (this.isMultiplayer) {
      if (!this.netAlive || this.netDowned) return;
      state.mag = Math.max(0, state.mag - 1);
      this.lastLocalNetFireMs = performance.now();
      this.fireCooldown = 1 / spec.fireRate;
      this.sound.playShot(this.activeWeapon);
      this.weaponsVm.triggerFire(this.activeWeapon);

      const isAiming = this.mouseRightDown || this.touchAdsToggled;
      const adsFactor = isAiming ? 0.52 : 1.0;
      const pitchKick = spec.recoilPitch * adsFactor;
      const yawKick = (Math.random() - 0.5) * 2 * spec.recoilYaw * adsFactor;
      this.player.addRecoil(pitchKick, yawKick);
      this.recoilBloom = Math.min(0.05, this.recoilBloom + spec.recoilPitch * 0.45);

      if (!(this.activeWeapon === 'sniper' && isAiming)) {
        this.weaponsVm.getMuzzleWorldPosition(_muzzleWorld);
        _spreadRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion).normalize();
        _spreadUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();
        const camFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
        this.vfx.spawnShellCasing(
          _muzzleWorld.clone().addScaledVector(camFwd, -0.35),
          _spreadRight,
          _spreadUp
        );
      }

      const pos = this.player.position;
      this.poseSendAccum = 0;
      this.netClient.sendPose(
        pos.x,
        pos.y,
        pos.z,
        this.player.yaw,
        this.player.pitch,
        this.hasReviveTargetInRange() && (this.keys.has('KeyE') || this.touchReviveHeld),
        true,
        this.player.isCrouching,
        this.player.leanAmount
      );

      _rayOrigin.copy(this.camera.position);
      const camForward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
      this.netClient.sendFire(
        _rayOrigin.x,
        _rayOrigin.y,
        _rayOrigin.z,
        camForward.x,
        camForward.y,
        camForward.z,
        isAiming,
        Math.max(0, this.lastServerTick - 1)
      );
      return;
    }

    state.mag -= 1;
    this.fireCooldown = 1 / spec.fireRate;
    this.sound.playShot(this.activeWeapon);
    this.weaponsVm.triggerFire(this.activeWeapon);

    const isAiming = this.mouseRightDown || this.touchAdsToggled;
    const adsFactor = isAiming ? 0.52 : 1.0;

    // Camera recoil
    const pitchKick = spec.recoilPitch * adsFactor;
    const yawKick = (Math.random() - 0.5) * 2 * spec.recoilYaw * adsFactor;
    this.player.addRecoil(pitchKick, yawKick);
    this.recoilBloom = Math.min(0.05, this.recoilBloom + spec.recoilPitch * 0.45);

    // Muzzle origin for tracer visual + brass shell ejection
    this.weaponsVm.getMuzzleWorldPosition(_muzzleWorld);
    if (this.activeWeapon === 'sniper' && isAiming) {
      _muzzleWorld.copy(this.camera.position).add(new THREE.Vector3(0, -0.1, 0));
    } else {
      _spreadRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion).normalize();
      _spreadUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();
      const camFwdShell = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
      this.vfx.spawnShellCasing(
        _muzzleWorld.clone().addScaledVector(camFwdShell, -0.35),
        _spreadRight,
        _spreadUp
      );
    }

    const crouchSpreadMult = this.player.isCrouching ? 0.72 : 1.0;
    const baseSpread =
      ((isAiming ? spec.adsSpread : spec.baseSpread) +
        (this.player.isMoving ? spec.moveSpreadBonus * (isAiming ? 0.35 : 1) : 0) +
        this.recoilBloom * (isAiming ? 0.35 : 1)) *
      crouchSpreadMult;

    // Camera axes for spread perturbation
    _rayOrigin.copy(this.camera.position);
    const camForward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    _spreadRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion).normalize();
    _spreadUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();

    const enemyMeshes = this.enemyMgr.getAllHitMeshes();
    let bestHitType: 'none' | 'body' | 'head' = 'none';
    let anyKill = false;

    for (let p = 0; p < spec.pellets; p++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = Math.sqrt(Math.random()) * baseSpread;
      _rayDir
        .copy(camForward)
        .addScaledVector(_spreadRight, Math.cos(ang) * rad)
        .addScaledVector(_spreadUp, Math.sin(ang) * rad)
        .normalize();

      this.raycaster.set(_rayOrigin, _rayDir);
      this.raycaster.far = spec.range;

      const worldHits = this.raycaster.intersectObjects(this.arena.raycastMeshes, false);
      const worldDist = worldHits.length > 0 ? worldHits[0].distance : spec.range;

      const enemyHits = this.raycaster.intersectObjects(enemyMeshes, false);
      let tracerEnd = _rayOrigin.clone().addScaledVector(_rayDir, worldDist);

      if (enemyHits.length > 0 && enemyHits[0].distance <= worldDist) {
        const hit = enemyHits[0];
        tracerEnd = hit.point.clone();
        const enemyId = hit.object.userData.enemyId as number;
        const isHead = Boolean(hit.object.userData.isHead);
        const enemy = this.enemyMgr.findById(enemyId);

        if (enemy) {
          // Shotgun damage falloff beyond 14m
          let dmg = spec.damage;
          if (this.activeWeapon === 'shotgun' && hit.distance > 12) {
            const falloff = Math.max(0.35, 1 - (hit.distance - 12) / 30);
            dmg = Math.round(dmg * falloff);
          }
          if (isHead) dmg *= 2;

          if (isHead) bestHitType = 'head';
          else if (bestHitType === 'none') bestHitType = 'body';

          const killed = this.enemyMgr.damageEnemy(enemy, dmg);
          this.vfx.spawnImpactSparks(hit.point, isHead ? 7 : 4, false);

          if (killed) {
            anyKill = true;
            this.handleEnemyKilled(enemy, isHead);
          }
        }
      } else if (worldHits.length > 0) {
        this.vfx.spawnImpactSparks(worldHits[0].point, 3, false);
      }

      this.vfx.spawnTracer(_muzzleWorld, tracerEnd, spec.tracerColor);
    }

    if (bestHitType !== 'none') {
      this.hitMarker = bestHitType;
      this.hitMarkerTimer = 0.16;
      this.sound.playHitMarker(bestHitType === 'head');
    }
    if (anyKill) {
      this.sound.playKillConfirm();
      if (this.activeWeapon === 'sniper' || this.activeWeapon === 'shotgun') {
        this.hitstopTimer = 0.035;
      }
    }

    if (state.mag === 0 && (state.reserve > 0 || state.reserve < 0)) {
      this.tryStartReload();
    }
  }

  private handleEnemyKilled(enemy: EnemyInstance, byHeadshot: boolean): void {
    const scoreMult = DIFFICULTY_SPECS[this.difficulty].scoreMult;
    const baseScore = Math.round((enemy.spec.score + (byHeadshot ? 50 : 0)) * scoreMult);
    this.score += baseScore;
    this.kills += 1;
    if (byHeadshot) this.headshots += 1;
    if (this.score > this.highScore) {
      this.highScore = this.score;
      try {
        localStorage.setItem(HIGH_SCORE_KEY, String(this.highScore));
      } catch {
        // ignore
      }
    }

    this.sound.playEnemyDestroy();
    const boomPos = enemy.group.position.clone().add(new THREE.Vector3(0, 1.0, 0));
    this.vfx.spawnImpactSparks(boomPos, 16, true);

    // Mode 1: Gun Upgrade automatic progression by kill thresholds
    if (this.mode === 'gun_upgrade') {
      let targetTier = GUN_UPGRADE_TIERS[0];
      for (const tier of GUN_UPGRADE_TIERS) {
        if (this.kills >= tier.killsRequired) {
          targetTier = tier;
        }
      }
      if (targetTier.weapon !== this.activeWeapon) {
        const nextSpec = WEAPON_SPECS[targetTier.weapon];
        this.weaponStates[targetTier.weapon] = {
          unlocked: true,
          mag: nextSpec.magSize,
          reserve: nextSpec.maxReserve > 0 ? nextSpec.maxReserve : -1,
        };
        this.activeWeapon = targetTier.weapon;
        this.isReloading = false;
        this.reloadTimer = 0;
        this.recoilBloom = 0;
        this.weaponsVm.setActiveWeapon(targetTier.weapon);
        this.sound.playWeaponUnlock();
        this.unlockBanner = 'WEAPON UPGRADED';
        this.unlockBannerTimer = 3.2;
        this.pickupNotice = `EQUIPPED: ${nextSpec.name}`;
        this.pickupNoticeTimer = 2.8;
      }
    }

    // Drop ammo, health, or armor pack
    const dropRoll = Math.random();
    let dropKind: PickupKind | null = null;
    if (dropRoll < 0.42) dropKind = 'ammo';
    else if (dropRoll < 0.68) dropKind = 'health';
    else if (dropRoll < 0.88) dropKind = 'armor';

    if (dropKind) {
      this.pickupMgr.spawn(dropKind, enemy.group.position);
    }

    this.enemyMgr.removeEnemy(enemy);
  }

  private handlePickupCollected = (kind: PickupKind): boolean => {
    if (kind === 'health') {
      if (this.health >= this.maxHealth) return false;
      this.health = Math.min(this.maxHealth, this.health + 28);
      this.pickupNotice = '+28 HEALTH';
    } else if (kind === 'armor') {
      if (this.armor >= this.maxArmor) return false;
      this.armor = Math.min(this.maxArmor, this.armor + 30);
      this.pickupNotice = '+30 ARMOR';
    } else {
      let addedAmmo = false;
      for (const id of WEAPON_ORDER) {
        const st = this.weaponStates[id];
        const sp = WEAPON_SPECS[id];
        if (st.unlocked && sp.maxReserve > 0 && st.reserve < sp.maxReserve) {
          const addAmt = Math.max(2, Math.ceil(sp.magSize * 0.8));
          st.reserve = Math.min(sp.maxReserve, st.reserve + addAmt);
          addedAmmo = true;
        }
      }
      const addedFrag = this.grenades < this.maxGrenades;
      if (addedFrag) {
        this.grenades = Math.min(this.maxGrenades, this.grenades + 1);
      }
      if (!addedAmmo && !addedFrag && this.weaponStates.pistol.mag === WEAPON_SPECS.pistol.magSize) {
        const hasUnlockedReserveWeapon = WEAPON_ORDER.some(
          (id) => id !== 'pistol' && this.weaponStates[id].unlocked
        );
        if (!hasUnlockedReserveWeapon) return false;
      }
      this.pickupNotice = addedFrag
        ? addedAmmo
          ? '+AMMO & +1 FRAG'
          : '+1 FRAG GRENADE'
        : '+AMMO RESUPPLY';
    }

    this.pickupNoticeTimer = 1.6;
    this.sound.playPickup(kind);
    return true;
  };

  private handlePlayerHit = (damage: number): void => {
    if (this.phase !== 'playing') return;

    let remaining = damage;
    if (this.armor > 0) {
      const absorbed = Math.min(this.armor, Math.round(damage * 0.65));
      this.armor -= absorbed;
      remaining -= absorbed;
    }
    this.health = Math.max(0, this.health - remaining);
    this.damageFlash = 1.0;
    this.player.addShake(0.24);
    this.sound.playPlayerHit();

    if (this.health <= 0) {
      if (this.mode === 'gun_upgrade') {
        this.activeWeapon = 'pistol';
        this.weaponStates = this.createInitialWeaponStates();
        this.weaponsVm.setActiveWeapon('pistol');
      }
      this.phase = 'gameover';
      this.releasePointerLock();
      this.emitHud();
    }
  };

  private hasLineOfSight = (from: THREE.Vector3, to: THREE.Vector3): boolean => {
    _rayDir.subVectors(to, from);
    const dist = _rayDir.length();
    if (dist < 0.01) return true;
    _rayDir.divideScalar(dist);
    this.raycaster.set(from, _rayDir);
    this.raycaster.far = dist;
    const hits = this.raycaster.intersectObjects(this.arena.raycastMeshes, false);
    return hits.length === 0;
  };

  private startLoop(): void {
    const afterDraw = (cb: () => void) => {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (this.disposed) return;
      const rawDt = this.clock.getDelta();
      const dt = Math.min(rawDt, 0.05);
      const elapsed = this.clock.elapsedTime;

      this.update(dt, elapsed);
      if (this.isSoftwareGl || !this.composer) {
        this.renderer.render(this.scene, this.camera);
      } else {
        this.composer.render();
      }

      if (this.isSoftwareGl) {
        afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    this.frameId = requestAnimationFrame(tick);
  }

  private update(dt: number, elapsed: number): void {
    if (
      this.phase === 'menu' ||
      this.phase === 'mode_select' ||
      this.phase === 'loadout_select' ||
      this.phase === 'mp_menu' ||
      this.phase === 'mp_lobby'
    ) {
      // Atmospheric orbital camera pan around the arena
      const angle = elapsed * 0.14;
      const radius = 26;
      this.camera.position.set(
        Math.cos(angle) * radius,
        10.5 + Math.sin(elapsed * 0.25) * 1.4,
        Math.sin(angle) * radius
      );
      this.camera.lookAt(0, 1.8, 0);
      if (this.camera.fov !== 70) {
        this.camera.fov = 70;
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    if (this.phase === 'paused' && this.isMultiplayer) {
      // Keep remote players, robots, pickups, grenades, and VFX alive behind the pause menu in live multiplayer
      this.remotePlayers.update(dt);
      this.enemyMgr.syncFromServer(this.latestNetEnemies, dt);
      this.pickupMgr.syncFromServer(this.latestNetPickups, dt, elapsed);
      this.grenadeMgr.syncFromServer(this.latestNetGrenades, dt);
      this.vfx.update(dt, this.player.position, this.arena, () => {});
      return;
    }

    if (this.phase !== 'playing') {
      return;
    }

    this.grenadeCooldown = Math.max(0, this.grenadeCooldown - dt);

    // Brief hitstop on heavy sniper/shotgun kills (single-player only)
    if (!this.isMultiplayer && this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      return;
    }

    if (this.isMultiplayer) {
      const spec = WEAPON_SPECS[this.activeWeapon];
      const canAct = this.netAlive && !this.netDowned;
      const isAiming = canAct && (this.mouseRightDown || this.touchAdsToggled) && !this.isReloading;
      const isSniperScoped = canAct && this.activeWeapon === 'sniper' && isAiming;

      const targetFov = isAiming ? spec.adsFov : this.player.isSprinting && canAct ? 80 : 75;
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 15, dt);
        this.camera.updateProjectionMatrix();
      }

      this.weaponsVm.container.visible = canAct;

      let bobX = 0;
      let bobY = 0;
      const reviveInRange = this.hasReviveTargetInRange();
      if (canAct) {
        const wasGrounded = this.player.isGrounded;
        const forwardHeld = this.keys.has('KeyW') || this.keys.has('ArrowUp');
        const sprintHeld = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
        const effectiveSprint = sprintHeld || this.touchSprint;
        const movingForward = forwardHeld || this.touchMoveForward > 0.35;
        if (effectiveSprint && movingForward) {
          this.crouchToggled = false;
          this.touchAdsToggled = false;
        }
        const crouchHeld =
          this.crouchToggled ||
          this.keys.has('ControlLeft') ||
          this.keys.has('ControlRight');
        const keyLean =
          (this.keys.has('KeyQ') ? -1 : 0) +
          (this.keys.has('KeyE') && !reviveInRange ? 1 : 0);
        const leanInput = keyLean !== 0 ? keyLean : this.touchLean;
        const input: PlayerInputState = {
          forward: forwardHeld,
          backward: this.keys.has('KeyS') || this.keys.has('ArrowDown'),
          left: this.keys.has('KeyA') || this.keys.has('ArrowLeft'),
          right: this.keys.has('KeyD') || this.keys.has('ArrowRight'),
          moveForward: this.touchMoveForward,
          moveRight: this.touchMoveRight,
          sprint: effectiveSprint,
          jumpPressed: this.jumpJustPressed,
          crouch: crouchHeld,
          lean: leanInput,
        };
        this.jumpJustPressed = false;

        const bob = this.player.update(dt, input, this.arena, spec.moveSpeedMult, isAiming);
        bobX = bob.bobX;
        bobY = bob.bobY;
        if (wasGrounded && !this.player.isGrounded && this.player.velocity.y > 2) {
          this.sound.playJump();
        }
        this.player.applyToCamera(this.camera, bobX, bobY);
      } else {
        this.jumpJustPressed = false;
        this.crouchToggled = false;
        this.touchAdsToggled = false;
        this.player.applyToCamera(this.camera, 0, -0.45);
      }

      this.fireCooldown = Math.max(0, this.fireCooldown - dt);
      this.recoilBloom = Math.max(0, this.recoilBloom - dt * 0.09);

      const autoFireReady =
        canAct &&
        this.touchActive &&
        this.settings.mobileAutoFire &&
        this.weaponStates[this.activeWeapon].mag > 0 &&
        this.checkMobileAutoFire(spec.range);
      const wantsFire =
        (this.mouseLeftDown && this.pointerLocked) ||
        (this.touchActive && (this.touchFireHeld || autoFireReady));

      if (canAct && wantsFire && this.fireCooldown <= 0 && !this.isReloading) {
        if (autoFireReady || spec.automatic || !this.semiTriggerConsumed) {
          this.fireActiveWeapon();
          if (!spec.automatic && !autoFireReady) {
            this.semiTriggerConsumed = true;
          }
        }
      }

      this.weaponsVm.update(
        dt,
        isAiming,
        isSniperScoped,
        this.isReloading,
        this.netReloadProgress,
        bobX,
        bobY,
        canAct && this.player.isSprinting
      );

      // Send local pose, posture & revive key state to server at 20Hz
      this.poseSendAccum += dt;
      if (this.poseSendAccum >= 0.05) {
        this.poseSendAccum = 0;
        const pos = this.player.position;
        this.netClient.sendPose(
          pos.x,
          pos.y,
          pos.z,
          this.player.yaw,
          this.player.pitch,
          canAct && reviveInRange && (this.keys.has('KeyE') || this.touchReviveHeld),
          false,
          canAct && this.player.isCrouching,
          canAct ? this.player.leanAmount : 0
        );
      }

      this.remotePlayers.update(dt);
      this.enemyMgr.syncFromServer(this.latestNetEnemies, dt);
      this.pickupMgr.syncFromServer(this.latestNetPickups, dt, elapsed);
      this.grenadeMgr.syncFromServer(this.latestNetGrenades, dt);
      // Visual projectile flight only; damage is server-authoritative
      this.vfx.update(dt, this.player.position, this.arena, () => {});
    } else {
      const spec = WEAPON_SPECS[this.activeWeapon];
      const isAiming = (this.mouseRightDown || this.touchAdsToggled) && !this.isReloading;
      const isSniperScoped = this.activeWeapon === 'sniper' && isAiming;

      // Smooth FOV interpolation for ADS / sniper zoom
      const targetFov = isAiming ? spec.adsFov : this.player.isSprinting ? 80 : 75;
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 15, dt);
        this.camera.updateProjectionMatrix();
      }

      // Player movement & solid collision
      const wasGrounded = this.player.isGrounded;
      const forwardHeld = this.keys.has('KeyW') || this.keys.has('ArrowUp');
      const sprintHeld = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
      const effectiveSprint = sprintHeld || this.touchSprint;
      const movingForward = forwardHeld || this.touchMoveForward > 0.35;
      if (effectiveSprint && movingForward) {
        this.crouchToggled = false;
        this.touchAdsToggled = false;
      }
      const crouchHeld =
        this.crouchToggled ||
        this.keys.has('ControlLeft') ||
        this.keys.has('ControlRight');
      const keyLean = (this.keys.has('KeyQ') ? -1 : 0) + (this.keys.has('KeyE') ? 1 : 0);
      const leanInput = keyLean !== 0 ? keyLean : this.touchLean;
      const input: PlayerInputState = {
        forward: forwardHeld,
        backward: this.keys.has('KeyS') || this.keys.has('ArrowDown'),
        left: this.keys.has('KeyA') || this.keys.has('ArrowLeft'),
        right: this.keys.has('KeyD') || this.keys.has('ArrowRight'),
        moveForward: this.touchMoveForward,
        moveRight: this.touchMoveRight,
        sprint: effectiveSprint,
        jumpPressed: this.jumpJustPressed,
        crouch: crouchHeld,
        lean: leanInput,
      };
      this.jumpJustPressed = false;

      const { bobX, bobY } = this.player.update(dt, input, this.arena, spec.moveSpeedMult, isAiming);
      if (wasGrounded && !this.player.isGrounded && this.player.velocity.y > 2) {
        this.sound.playJump();
      }
      this.player.applyToCamera(this.camera, bobX, bobY);

      // Weapon cooldowns, reload & firing
      this.fireCooldown = Math.max(0, this.fireCooldown - dt);
      this.recoilBloom = Math.max(0, this.recoilBloom - dt * 0.09);

      if (this.isReloading) {
        this.reloadTimer -= dt;
        if (this.reloadTimer <= 0) {
          this.finishReload();
        }
      }

      const autoFireReady =
        this.touchActive &&
        this.settings.mobileAutoFire &&
        this.weaponStates[this.activeWeapon].mag > 0 &&
        this.checkMobileAutoFire(spec.range);
      const wantsFire =
        (this.mouseLeftDown && this.pointerLocked) ||
        (this.touchActive && (this.touchFireHeld || autoFireReady));

      if (wantsFire && this.fireCooldown <= 0 && !this.isReloading) {
        if (autoFireReady || spec.automatic || !this.semiTriggerConsumed) {
          this.fireActiveWeapon();
          if (!spec.automatic && !autoFireReady) {
            this.semiTriggerConsumed = true;
          }
        }
      }

      const reloadProgress = this.isReloading
        ? 1 - Math.max(0, this.reloadTimer / this.reloadDuration)
        : 0;

      this.weaponsVm.update(
        dt,
        isAiming,
        isSniperScoped,
        this.isReloading,
        reloadProgress,
        bobX,
        bobY,
        this.player.isSprinting
      );

      // Wave spawning & progression
      if (this.waveQueue.length > 0) {
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0 && this.enemyMgr.enemies.length < 14) {
          const nextType = this.waveQueue.shift()!;
          const spawnPt = this.pickFarthestSpawnPoint();
          const waveScale = 1 + (this.wave - 1) * 0.12;
          const diff = DIFFICULTY_SPECS[this.difficulty];
          this.enemyMgr.spawn(nextType, spawnPt, waveScale, undefined, {
            hpMult: diff.enemyHpMult,
            speedMult: diff.enemySpeedMult,
            damageMult: diff.enemyDamageMult,
            fireRateMult: diff.enemyFireRateMult,
          });
          this.spawnTimer = Math.max(0.45, 1.35 - this.wave * 0.08);
        }
      } else if (this.enemyMgr.enemies.length === 0) {
        if (this.waveIntermissionTimer <= 0) {
          this.onWaveCleared();
        } else {
          this.waveIntermissionTimer -= dt;
          if (this.waveIntermissionTimer <= 0) {
            this.startWave(this.wave + 1);
          }
        }
      }

      // Update enemies
      const playerEyeOffset = this.player.isCrouching ? 0.92 : 1.35;
      const aimCenterY = this.player.isCrouching ? 0.78 : 1.25;
      this.enemyMgr.update(
        dt,
        this.player.position,
        this.arena,
        this.hasLineOfSight,
        (enemy, origin) => {
          if (!enemy.spec.ranged) {
            const d = enemy.group.position.distanceTo(this.player.position);
            if (d <= enemy.spec.attackRange + 0.5) {
              this.handlePlayerHit(enemy.damage);
            }
          } else {
            this.sound.playEnemyShot(enemy.type);
            const target = new THREE.Vector3(
              this.player.position.x + (Math.random() - 0.5) * 0.7,
              this.player.position.y + aimCenterY + (Math.random() - 0.5) * 0.4,
              this.player.position.z + (Math.random() - 0.5) * 0.7
            );
            const projSpeed = enemy.type === 'heavy' ? 22 : 27;
            this.vfx.spawnEnemyProjectile(
              origin,
              target,
              projSpeed,
              enemy.damage,
              enemy.type === 'heavy'
            );
          }
        },
        playerEyeOffset
      );

      // Update pickups, grenades & VFX
      this.pickupMgr.update(dt, elapsed, this.player.position, this.handlePickupCollected);
      this.grenadeMgr.updateLocal(
        dt,
        (pos, intensity) => {
          const d = pos.distanceTo(this.player.position);
          if (d < 28) {
            this.sound.playGrenadeBounce(intensity * (1 - d / 28));
          }
        },
        this.handleLocalGrenadeDetonate,
        this.mapId
      );
      this.vfx.update(dt, this.player.position, this.arena, this.handlePlayerHit, this.player.height);
    }

    // Timers for HUD banners & flashes
    if (this.hitMarkerTimer > 0) {
      this.hitMarkerTimer -= dt;
      if (this.hitMarkerTimer <= 0) this.hitMarker = 'none';
    }
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.6);

    if (this.waveBannerTimer > 0) {
      this.waveBannerTimer -= dt;
      if (this.waveBannerTimer <= 0) this.waveBanner = null;
    }
    if (this.unlockBannerTimer > 0) {
      this.unlockBannerTimer -= dt;
      if (this.unlockBannerTimer <= 0) this.unlockBanner = null;
    }
    if (this.pickupNoticeTimer > 0) {
      this.pickupNoticeTimer -= dt;
      if (this.pickupNoticeTimer <= 0) this.pickupNotice = null;
    }

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.032) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private pickFarthestSpawnPoint(): THREE.Vector3 {
    const pts = this.arena.spawnPoints;
    // Pick among the 4 farthest points from player so enemies don't pop right in your face
    const sorted = [...pts].sort(
      (a, b) =>
        b.distanceToSquared(this.player.position) - a.distanceToSquared(this.player.position)
    );
    const chosen = sorted[Math.floor(Math.random() * Math.min(4, sorted.length))];
    return new THREE.Vector3(
      chosen.x + (Math.random() - 0.5) * 2.5,
      0,
      chosen.z + (Math.random() - 0.5) * 2.5
    );
  }

  private computeEnemyBars(): EnemyHealthBarHud[] {
    if (this.phase !== 'playing') return [];
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const bars: EnemyHealthBarHud[] = [];

    for (const e of this.enemyMgr.enemies) {
      const dist = e.group.position.distanceTo(this.camera.position);
      if (dist > 34 && e.hp === e.maxHp) continue;

      _projVec.set(e.group.position.x, e.group.position.y + e.spec.height + 0.35, e.group.position.z);
      _projVec.project(this.camera);

      // Behind camera check
      if (_projVec.z > 1) continue;

      const sx = (_projVec.x * 0.5 + 0.5) * w;
      const sy = (-_projVec.y * 0.5 + 0.5) * h;

      if (sx < -60 || sx > w + 60 || sy < -40 || sy > h + 40) continue;

      bars.push({
        id: e.id,
        x: sx,
        y: sy,
        hp: Math.max(0, e.hp),
        maxHp: e.maxHp,
        type: e.type,
        label: ENEMY_SPECS[e.type].label,
        distance: dist,
      });
    }
    return bars;
  }

  private hasReviveTargetInRange(): boolean {
    if (!this.isMultiplayer || this.matchType !== 'coop') return false;
    for (const rig of this.remotePlayers.getRemoteStates()) {
      const st = rig.state;
      if (!st.alive || !st.downed) continue;
      const dist = Math.hypot(
        rig.group.position.x - this.player.position.x,
        rig.group.position.y - this.player.position.y,
        rig.group.position.z - this.player.position.z
      );
      if (dist < 3.15) return true;
    }
    return false;
  }

  private computeRemotePlayerLabels(): {
    labels: RemotePlayerLabelHud[];
    reviveTargetName: string | null;
    reviveTargetProgress: number;
  } {
    if (!this.isMultiplayer || this.phase !== 'playing') {
      return { labels: [], reviveTargetName: null, reviveTargetProgress: 0 };
    }
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const labels: RemotePlayerLabelHud[] = [];
    let reviveTargetName: string | null = null;
    let reviveTargetProgress = 0;
    let bestReviveDist = 3.15;

    for (const rig of this.remotePlayers.getRemoteStates()) {
      const st = rig.state;
      if (!st.alive) continue;

      const worldDist = Math.hypot(
        rig.group.position.x - this.player.position.x,
        rig.group.position.y - this.player.position.y,
        rig.group.position.z - this.player.position.z
      );

      if (this.matchType === 'coop' && st.downed && worldDist < bestReviveDist) {
        bestReviveDist = worldDist;
        reviveTargetName = st.name;
        reviveTargetProgress = st.reviveProgress;
      }

      // In Deathmatch, only show nameplates when fairly close or damaged in line of sight
      const camDist = rig.group.position.distanceTo(this.camera.position);
      if (this.matchType === 'deathmatch' && camDist > 22) continue;

      _projVec.set(rig.group.position.x, rig.group.position.y + 2.05, rig.group.position.z);
      _projVec.project(this.camera);
      if (_projVec.z > 1) continue;

      const sx = (_projVec.x * 0.5 + 0.5) * w;
      const sy = (-_projVec.y * 0.5 + 0.5) * h;
      if (sx < -80 || sx > w + 80 || sy < -40 || sy > h + 40) continue;

      labels.push({
        id: st.id,
        name: st.name,
        x: sx,
        y: sy,
        hp: st.health,
        maxHp: st.maxHealth,
        downed: st.downed,
        alive: st.alive,
        reviveProgress: st.reviveProgress,
        distance: camDist,
      });
    }

    return { labels, reviveTargetName, reviveTargetProgress };
  }

  private getUpgradeProgress(): UpgradeProgressHud {
    const kCount = this.isMultiplayer ? this.upgradeKills : this.kills;
    let currentIdx = 0;
    for (let i = 0; i < GUN_UPGRADE_TIERS.length; i++) {
      if (kCount >= GUN_UPGRADE_TIERS[i].killsRequired) {
        currentIdx = i;
      }
    }
    const current = GUN_UPGRADE_TIERS[currentIdx];
    const next =
      currentIdx + 1 < GUN_UPGRADE_TIERS.length ? GUN_UPGRADE_TIERS[currentIdx + 1] : null;
    return {
      currentWeapon: current.weapon,
      nextWeapon: next ? next.weapon : null,
      kills: kCount,
      prevThreshold: current.killsRequired,
      nextThreshold: next ? next.killsRequired : null,
    };
  }

  private checkMobileAutoFire(range: number): boolean {
    _rayOrigin.copy(this.camera.position);
    _rayDir.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    this.raycaster.set(_rayOrigin, _rayDir);
    this.raycaster.far = range;

    const worldHits = this.raycaster.intersectObjects(this.arena.raycastMeshes, false);
    const maxDist = worldHits.length > 0 ? Math.min(range, worldHits[0].distance) : range;

    if (!this.isMultiplayer || this.matchType === 'coop') {
      const enemyMeshes = this.enemyMgr.getAllHitMeshes();
      if (enemyMeshes.length === 0) return false;
      const hits = this.raycaster.intersectObjects(enemyMeshes, false);
      return hits.length > 0 && hits[0].distance <= maxDist;
    }

    // Multiplayer Deathmatch: test ray vs living remote player torso/head bounds
    for (const rig of this.remotePlayers.getRemoteStates()) {
      const st = rig.state;
      if (!st.alive || st.downed) continue;
      const px = rig.group.position.x;
      const py = rig.group.position.y;
      const pz = rig.group.position.z;
      const topY = py + (st.crouching ? 1.28 : 1.72);
      const bottomY = py + 0.25;

      const dx = px - _rayOrigin.x;
      const dz = pz - _rayOrigin.z;
      const tProj = dx * _rayDir.x + (py + 0.95 - _rayOrigin.y) * _rayDir.y + dz * _rayDir.z;
      if (tProj < 0.4 || tProj > maxDist) continue;

      const closestX = _rayOrigin.x + _rayDir.x * tProj;
      const closestY = _rayOrigin.y + _rayDir.y * tProj;
      const closestZ = _rayOrigin.z + _rayDir.z * tProj;
      if (closestY < bottomY || closestY > topY) continue;

      const horizDistSq = (closestX - px) * (closestX - px) + (closestZ - pz) * (closestZ - pz);
      if (horizDistSq <= 0.36 * 0.36) {
        return true;
      }
    }
    return false;
  }

  private emitHud(): void {
    const spec = WEAPON_SPECS[this.activeWeapon];
    const isAiming =
      (this.mouseRightDown || this.touchAdsToggled) &&
      !this.isReloading &&
      this.phase === 'playing';
    const isSniperScoped = this.activeWeapon === 'sniper' && isAiming;
    const crouchSpreadMult = this.player.isCrouching ? 0.72 : 1.0;
    const spreadRad =
      ((isAiming ? spec.adsSpread : spec.baseSpread) +
        (this.player.isMoving ? spec.moveSpreadBonus : 0) +
        this.recoilBloom) *
      crouchSpreadMult;

    const reloadProgress = this.isMultiplayer
      ? this.netReloadProgress
      : this.isReloading
        ? 1 - Math.max(0, this.reloadTimer / this.reloadDuration)
        : 0;

    const weaponsHud =
      this.mode === 'free_loadout'
        ? this.loadout.map((id, idx) => {
            const sp = WEAPON_SPECS[id];
            const st = this.weaponStates[id];
            return {
              id,
              slot: idx + 1,
              shortName: sp.shortName,
              name: sp.name,
              unlocked: true,
              mag: st.mag,
              magSize: sp.magSize,
              reserve: st.reserve,
            };
          })
        : WEAPON_ORDER.map((id) => {
            const sp = WEAPON_SPECS[id];
            const st = this.weaponStates[id];
            return {
              id,
              slot: sp.slot,
              shortName: sp.shortName,
              name: sp.name,
              unlocked: st.unlocked,
              mag: st.mag,
              magSize: sp.magSize,
              reserve: st.reserve,
            };
          });

    const remoteInfo = this.computeRemotePlayerLabels();

    this.onHudUpdate({
      phase: this.phase,
      isMultiplayer: this.isMultiplayer,
      roomCode: this.lobbyState?.code ?? null,
      matchType: this.matchType,
      mode: this.mode,
      mapId: this.mapId,
      difficulty: this.difficulty,
      loadout: [...this.loadout] as [WeaponId, WeaponId],
      canResumeMatch: this.pausedMatchActive,
      crouching: this.player.isCrouching,
      lean: this.player.leanAmount,
      health: Math.ceil(this.health),
      maxHealth: this.maxHealth,
      armor: Math.ceil(this.armor),
      maxArmor: this.maxArmor,
      alive: this.isMultiplayer ? this.netAlive : this.health > 0,
      downed: this.isMultiplayer ? this.netDowned : false,
      respawnTimer: this.isMultiplayer ? this.netRespawnTimer : 0,
      reviveTargetName: remoteInfo.reviveTargetName,
      reviveProgress: this.isMultiplayer
        ? this.netDowned
          ? this.netReviveProgress
          : remoteInfo.reviveTargetProgress
        : 0,
      score: this.score,
      highScore: this.highScore,
      kills: this.kills,
      deaths: this.deaths,
      headshots: this.headshots,
      wave: this.wave,
      enemiesRemaining: this.isMultiplayer
        ? this.netEnemiesRemaining
        : this.enemyMgr.enemies.length + this.waveQueue.length,
      waveBanner: this.waveBanner,
      unlockBanner: this.unlockBanner,
      pickupNotice: this.pickupNotice,
      activeWeapon: this.activeWeapon,
      weapons: weaponsHud,
      upgradeProgress: this.getUpgradeProgress(),
      isReloading: this.isReloading,
      reloadProgress,
      isAiming,
      isSniperScoped,
      crosshairSpreadPx: Math.min(44, Math.max(6, spreadRad * 460)),
      hitMarker: this.hitMarker,
      damageFlash: this.damageFlash,
      pointerLocked: this.pointerLocked,
      enemyBars: this.computeEnemyBars(),
      remoteLabels: remoteInfo.labels,
      scoreboard: this.netScoreboard,
      matchWinner: this.netMatchWinner,
      grenades: this.grenades,
      maxGrenades: this.maxGrenades,
      grenadeCooldown: this.grenadeCooldown,
      touchActive: this.touchActive,
      autoFire: this.settings.mobileAutoFire,
      sprintLocked: this.touchSprint,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.releasePointerLock();
    this.unbindEvents();

    this.netClient.dispose();
    this.remotePlayers.dispose();
    this.enemyMgr.dispose();
    this.pickupMgr.dispose();
    this.grenadeMgr.dispose();
    this.vfx.dispose();
    this.weaponsVm.dispose();
    this.arena.dispose();
    this.textures.dispose();
    this.bloomPass?.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
