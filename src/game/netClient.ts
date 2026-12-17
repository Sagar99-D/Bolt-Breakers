import { io, Socket } from 'socket.io-client';
import type {
  GameMode,
  LobbyRoomState,
  MatchType,
  NetEnemyAttackEvent,
  NetMatchEndPayload,
  NetShotEvent,
  NetStateSnapshot,
  WeaponId,
} from './types';

const SERVER_URL_STORAGE_KEY = 'iron_sector_mp_url_v1';

export interface ServerProbeResult {
  reachable: boolean;
  multiplayer: boolean;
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

export interface NetClientHandlers {
  onLobbyState: (state: LobbyRoomState) => void;
  onNotice: (message: string) => void;
  onMatchStarted: (payload: { lobby: LobbyRoomState; snapshot: NetStateSnapshot }) => void;
  onReturnedLobby: (lobby: LobbyRoomState) => void;
  onGameState: (snapshot: NetStateSnapshot) => void;
  onShot: (event: NetShotEvent) => void;
  onEnemyAttack: (event: NetEnemyAttackEvent) => void;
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
  private handlers: NetClientHandlers;
  private serverUrl: string;

  constructor(handlers: NetClientHandlers) {
    this.handlers = handlers;
    this.serverUrl = resolveInitialServerUrl();
  }

  public get id(): string {
    return this.socket?.id ?? '';
  }

  public get connected(): boolean {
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
    const timer = window.setTimeout(() => controller.abort(), 3500);

    try {
      const resp = await fetch(healthUrl, {
        method: 'GET',
        signal: controller.signal,
        cache: 'no-store',
      });
      if (!resp.ok) {
        return { reachable: false, multiplayer: false, targetUrl: target };
      }
      const data = (await resp.json()) as {
        ok?: boolean;
        multiplayer?: boolean;
        platform?: string;
      };
      return {
        reachable: Boolean(data.ok),
        multiplayer: data.multiplayer !== false && Boolean(data.ok),
        platform: data.platform,
        targetUrl: target,
      };
    } catch {
      return { reachable: false, multiplayer: false, targetUrl: target };
    } finally {
      window.clearTimeout(timer);
    }
  }

  private async ensureConnected(): Promise<Socket> {
    if (this.socket && this.socket.connected) {
      return this.socket;
    }

    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }

    // Fast preflight check so Vercel serverless hosting gives an immediate clear message
    const probe = await this.probeServerHealth();
    if (probe.reachable && !probe.multiplayer) {
      throw new Error(
        'VERCEL_NO_WS'
      );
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

  private formatConnectError(err: unknown): string {
    if (err instanceof Error && err.message === 'VERCEL_NO_WS') {
      return 'Vercel does not run persistent Socket.IO servers. Enter your hosted Node server URL (Render/Railway/Fly.io) below or set VITE_MULTIPLAYER_URL.';
    }
    if (this.serverUrl) {
      return `Could not reach multiplayer server at ${this.serverUrl}. Check that it is running.`;
    }
    return 'Could not connect to multiplayer server. If hosted on Vercel, configure a hosted Node server URL below.';
  }

  public async createRoom(
    playerName: string
  ): Promise<{ ok: boolean; state?: LobbyRoomState; error?: string }> {
    try {
      const sock = await this.ensureConnected();
      return await new Promise((resolve) => {
        sock.emit(
          'room:create',
          { playerName },
          (res: { ok: boolean; state?: LobbyRoomState; error?: string }) => {
            resolve(res);
          }
        );
      });
    } catch (err) {
      return { ok: false, error: this.formatConnectError(err) };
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
    try {
      const sock = await this.ensureConnected();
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
    } catch (err) {
      return { ok: false, error: this.formatConnectError(err) };
    }
  }

  public setRoomConfig(mode: GameMode, matchType: MatchType): void {
    this.socket?.emit('room:config', { mode, matchType });
  }

  public setLoadout(loadout: [WeaponId, WeaponId]): void {
    this.socket?.emit('room:loadout', { loadout });
  }

  public startMatch(): void {
    this.socket?.emit('room:start');
  }

  public returnToLobby(): void {
    this.socket?.emit('room:returnLobby');
  }

  public leaveRoom(): void {
    this.socket?.emit('room:leave');
  }

  public sendPose(
    x: number,
    y: number,
    z: number,
    yaw: number,
    pitch: number,
    reviveHeld: boolean
  ): void {
    this.socket?.emit('player:pose', { x, y, z, yaw, pitch, reviveHeld });
  }

  public sendFire(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    isAiming: boolean
  ): void {
    this.socket?.emit('player:fire', { ox, oy, oz, dx, dy, dz, isAiming });
  }

  public sendSwitch(weaponId: WeaponId): void {
    this.socket?.emit('player:switch', { weaponId });
  }

  public sendReload(): void {
    this.socket?.emit('player:reload');
  }

  public dispose(): void {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
  }
}
