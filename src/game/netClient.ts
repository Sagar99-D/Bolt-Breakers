import { io, Socket } from 'socket.io-client';
import { P2PRoomTransport } from './p2pRoom';
import type {
  GameMode,
  LobbyRoomState,
  MapId,
  MatchType,
  NetEnemyAttackEvent,
  NetGrenadeExplodeEvent,
  NetMatchEndPayload,
  NetShotEvent,
  NetStateSnapshot,
  WeaponId,
} from './types';

const SERVER_URL_STORAGE_KEY = 'iron_sector_mp_url_v1';

export interface ServerProbeResult {
  reachable: boolean;
  multiplayer: boolean;
  mode: 'socketio' | 'p2p';
  platform?: string;
  targetUrl: string;
}

export function sanitizeServerUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function resolveInitialServerUrl(): string {
  if (typeof window !== 'undefined') {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromQuery = params.get('server');
      if (fromQuery) {
        const clean = sanitizeServerUrl(fromQuery);
        if (clean) {
          localStorage.setItem(SERVER_URL_STORAGE_KEY, clean);
          return clean;
        }
      }
      const fromStorage = localStorage.getItem(SERVER_URL_STORAGE_KEY);
      if (fromStorage) {
        const clean = sanitizeServerUrl(fromStorage);
        if (clean) return clean;
      }
    } catch {
      // ignore storage/query access issues
    }
  }

  const fromEnv = import.meta.env.VITE_MULTIPLAYER_URL;
  if (typeof fromEnv === 'string' && fromEnv.trim()) {
    return sanitizeServerUrl(fromEnv);
  }
  return '';
}

export function resolveInitialRoomCode(): string {
  if (typeof window === 'undefined') return '';
  try {
    const raw = new URLSearchParams(window.location.search).get('room');
    if (!raw) return '';
    const clean = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    return clean.length === 6 ? clean : '';
  } catch {
    return '';
  }
}

export interface NetClientHandlers {
  onLobbyState: (state: LobbyRoomState) => void;
  onNotice: (message: string) => void;
  onMatchStarted: (payload: { lobby: LobbyRoomState; snapshot: NetStateSnapshot }) => void;
  onReturnedLobby: (lobby: LobbyRoomState) => void;
  onGameState: (snapshot: NetStateSnapshot) => void;
  onShot: (event: NetShotEvent) => void;
  onEnemyAttack: (event: NetEnemyAttackEvent) => void;
  onGrenadeExplode: (event: NetGrenadeExplodeEvent) => void;
  onUpgraded: (weapon: WeaponId) => void;
  onHitFeedback: (hitType: 'body' | 'head', killed: boolean) => void;
  onDamaged: () => void;
  onPickup: (kind: 'health' | 'armor' | 'ammo', notice: string) => void;
  onBanner: (banner: string) => void;
  onMatchEnded: (payload: NetMatchEndPayload) => void;
  onDisconnect: (reason: string) => void;
}

export class MultiplayerClient {
  private socket: Socket | null = null;
  private p2p: P2PRoomTransport | null = null;
  private activeMode: 'socketio' | 'p2p' = 'socketio';
  private handlers: NetClientHandlers;
  private serverUrl: string;

  constructor(handlers: NetClientHandlers) {
    this.handlers = handlers;
    this.serverUrl = resolveInitialServerUrl();
  }

  public get id(): string {
    if (this.activeMode === 'p2p') {
      return this.p2p?.id ?? '';
    }
    return this.socket?.id ?? '';
  }

  public get connected(): boolean {
    if (this.activeMode === 'p2p') {
      return Boolean(this.p2p?.connected);
    }
    return Boolean(this.socket?.connected);
  }

  public getServerUrl(): string {
    return this.serverUrl;
  }

  public setServerUrl(rawUrl: string): { ok: boolean; normalized: string; error?: string } {
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      this.serverUrl = '';
      try {
        localStorage.removeItem(SERVER_URL_STORAGE_KEY);
      } catch {
        // ignore
      }
      if (this.socket) {
        this.socket.disconnect();
        this.socket = null;
      }
      return { ok: true, normalized: '' };
    }

    const clean = sanitizeServerUrl(trimmed);
    if (!clean) {
      return {
        ok: false,
        normalized: this.serverUrl,
        error: 'Enter a valid http:// or https:// server URL.',
      };
    }

    if (clean !== this.serverUrl && this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
    this.serverUrl = clean;
    try {
      localStorage.setItem(SERVER_URL_STORAGE_KEY, clean);
    } catch {
      // ignore
    }
    return { ok: true, normalized: clean };
  }

  public async probeServerHealth(overrideUrl?: string): Promise<ServerProbeResult> {
    const target = overrideUrl !== undefined ? sanitizeServerUrl(overrideUrl) : this.serverUrl;
    const base = target || (typeof window !== 'undefined' ? window.location.origin : '');
    const healthUrl = `${base}/api/health`;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3000);

    try {
      const resp = await fetch(healthUrl, {
        method: 'GET',
        signal: controller.signal,
        cache: 'no-store',
      });
      if (!resp.ok) {
        return {
          reachable: false,
          multiplayer: !target,
          mode: target ? 'socketio' : 'p2p',
          targetUrl: target,
        };
      }
      const data = (await resp.json()) as {
        ok?: boolean;
        multiplayer?: boolean;
        platform?: string;
      };
      const hasSocketIo = data.multiplayer !== false && Boolean(data.ok);
      if (hasSocketIo) {
        return {
          reachable: true,
          multiplayer: true,
          mode: 'socketio',
          platform: data.platform,
          targetUrl: target,
        };
      }
      // On serverless hosts like Vercel without a custom Socket.IO URL, fall back to WebRTC P2P
      return {
        reachable: true,
        multiplayer: !target,
        mode: target ? 'socketio' : 'p2p',
        platform: data.platform,
        targetUrl: target,
      };
    } catch {
      return {
        reachable: false,
        multiplayer: !target,
        mode: target ? 'socketio' : 'p2p',
        targetUrl: target,
      };
    } finally {
      window.clearTimeout(timer);
    }
  }

  private ensureP2P(): P2PRoomTransport {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
    if (!this.p2p) {
      this.p2p = new P2PRoomTransport(this.handlers);
    }
    this.activeMode = 'p2p';
    return this.p2p;
  }

  private async ensureSocketIO(): Promise<Socket> {
    if (this.p2p) {
      this.p2p.dispose();
      this.p2p = null;
    }
    this.activeMode = 'socketio';

    if (this.socket && this.socket.connected) {
      return this.socket;
    }

    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }

    const socket = this.serverUrl
      ? io(this.serverUrl, {
          transports: ['websocket', 'polling'],
          reconnection: true,
          reconnectionAttempts: 3,
          timeout: 6000,
        })
      : io({
          transports: ['websocket', 'polling'],
          reconnection: true,
          reconnectionAttempts: 3,
          timeout: 6000,
        });

    socket.on('room:state', (state: LobbyRoomState) => this.handlers.onLobbyState(state));
    socket.on('room:notice', (p: { message: string }) => this.handlers.onNotice(p.message));
    socket.on('match:started', (p: { lobby: LobbyRoomState; snapshot: NetStateSnapshot }) =>
      this.handlers.onMatchStarted(p)
    );
    socket.on('room:returnedLobby', (lobby: LobbyRoomState) =>
      this.handlers.onReturnedLobby(lobby)
    );
    socket.on('game:state', (snap: NetStateSnapshot) => this.handlers.onGameState(snap));
    socket.on('game:shot', (ev: NetShotEvent) => this.handlers.onShot(ev));
    socket.on('game:enemyAttack', (ev: NetEnemyAttackEvent) => this.handlers.onEnemyAttack(ev));
    socket.on('game:grenadeExplode', (ev: NetGrenadeExplodeEvent) =>
      this.handlers.onGrenadeExplode(ev)
    );
    socket.on('game:upgraded', (p: { weapon: WeaponId }) => this.handlers.onUpgraded(p.weapon));
    socket.on('game:hitFeedback', (p: { hitType: 'body' | 'head'; killed: boolean }) =>
      this.handlers.onHitFeedback(p.hitType, p.killed)
    );
    socket.on('game:damaged', () => this.handlers.onDamaged());
    socket.on('game:pickup', (p: { kind: 'health' | 'armor' | 'ammo'; notice: string }) =>
      this.handlers.onPickup(p.kind, p.notice)
    );
    socket.on('game:banner', (p: { banner: string }) => this.handlers.onBanner(p.banner));
    socket.on('match:ended', (p: NetMatchEndPayload) => this.handlers.onMatchEnded(p));
    socket.on('disconnect', (reason: string) => {
      if (reason !== 'io client disconnect') {
        this.handlers.onDisconnect('Disconnected from server.');
      }
    });

    this.socket = socket;

    return new Promise((resolve, reject) => {
      const onConnect = () => {
        cleanup();
        resolve(socket);
      };
      const onError = (err: Error) => {
        cleanup();
        reject(err);
      };
      const cleanup = () => {
        socket.off('connect', onConnect);
        socket.off('connect_error', onError);
      };
      socket.on('connect', onConnect);
      socket.on('connect_error', onError);
    });
  }

  public async createRoom(
    playerName: string
  ): Promise<{ ok: boolean; state?: LobbyRoomState; error?: string }> {
    const probe = await this.probeServerHealth();
    if (probe.mode === 'p2p') {
      return this.ensureP2P().createRoom(playerName);
    }

    try {
      const sock = await this.ensureSocketIO();
      return await new Promise((resolve) => {
        sock.emit(
          'room:create',
          { playerName },
          (res: { ok: boolean; state?: LobbyRoomState; error?: string }) => {
            resolve(res);
          }
        );
      });
    } catch {
      if (!this.serverUrl) {
        return this.ensureP2P().createRoom(playerName);
      }
      return {
        ok: false,
        error: `Could not reach multiplayer server at ${this.serverUrl}.`,
      };
    }
  }

  public async joinRoom(
    code: string,
    playerName: string
  ): Promise<{
    ok: boolean;
    state?: LobbyRoomState;
    snapshot?: NetStateSnapshot;
    error?: string;
  }> {
    const probe = await this.probeServerHealth();
    if (probe.mode === 'p2p') {
      return this.ensureP2P().joinRoom(code, playerName);
    }

    try {
      const sock = await this.ensureSocketIO();
      return await new Promise((resolve) => {
        sock.emit(
          'room:join',
          { code, playerName },
          (res: {
            ok: boolean;
            state?: LobbyRoomState;
            snapshot?: NetStateSnapshot;
            error?: string;
          }) => {
            resolve(res);
          }
        );
      });
    } catch {
      if (!this.serverUrl) {
        return this.ensureP2P().joinRoom(code, playerName);
      }
      return {
        ok: false,
        error: `Could not reach multiplayer server at ${this.serverUrl}.`,
      };
    }
  }

  public setRoomConfig(mode: GameMode, matchType: MatchType, mapId: MapId): void {
    if (this.activeMode === 'p2p') {
      this.p2p?.setRoomConfig(mode, matchType, mapId);
    } else {
      this.socket?.emit('room:config', { mode, matchType, mapId });
    }
  }

  public setLoadout(loadout: [WeaponId, WeaponId]): void {
    if (this.activeMode === 'p2p') {
      this.p2p?.setLoadout(loadout);
    } else {
      this.socket?.emit('room:loadout', { loadout });
    }
  }

  public startMatch(): void {
    if (this.activeMode === 'p2p') {
      this.p2p?.startMatch();
    } else {
      this.socket?.emit('room:start');
    }
  }

  public returnToLobby(): void {
    if (this.activeMode === 'p2p') {
      this.p2p?.returnToLobby();
    } else {
      this.socket?.emit('room:returnLobby');
    }
  }

  public leaveRoom(): void {
    if (this.activeMode === 'p2p') {
      this.p2p?.leaveRoom();
    } else {
      this.socket?.emit('room:leave');
    }
  }

  public sendPose(
    x: number,
    y: number,
    z: number,
    yaw: number,
    pitch: number,
    reviveHeld: boolean,
    force = false,
    crouching = false,
    lean = 0
  ): void {
    if (this.activeMode === 'p2p') {
      this.p2p?.sendPose(x, y, z, yaw, pitch, reviveHeld, force, crouching, lean);
    } else {
      this.socket?.emit('player:pose', { x, y, z, yaw, pitch, reviveHeld, crouching, lean });
    }
  }

  public sendFire(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    isAiming: boolean,
    seenTick?: number
  ): void {
    if (this.activeMode === 'p2p') {
      this.p2p?.sendFire(ox, oy, oz, dx, dy, dz, isAiming, seenTick);
    } else {
      this.socket?.emit('player:fire', { ox, oy, oz, dx, dy, dz, isAiming, seenTick });
    }
  }

  public sendSwitch(weaponId: WeaponId): void {
    if (this.activeMode === 'p2p') {
      this.p2p?.sendSwitch(weaponId);
    } else {
      this.socket?.emit('player:switch', { weaponId });
    }
  }

  public sendReload(): void {
    if (this.activeMode === 'p2p') {
      this.p2p?.sendReload();
    } else {
      this.socket?.emit('player:reload');
    }
  }

  public sendGrenade(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number
  ): void {
    if (this.activeMode === 'p2p') {
      this.p2p?.sendGrenade(ox, oy, oz, dx, dy, dz);
    } else {
      this.socket?.emit('player:grenade', { ox, oy, oz, dx, dy, dz });
    }
  }

  public dispose(): void {
    if (this.p2p) {
      this.p2p.dispose();
      this.p2p = null;
    }
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
  }
}
