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

  constructor(handlers: NetClientHandlers) {
    this.handlers = handlers;
  }

  public get id(): string {
    return this.socket?.id ?? '';
  }

  public get connected(): boolean {
    return Boolean(this.socket?.connected);
  }

  private ensureConnected(): Promise<Socket> {
    if (this.socket && this.socket.connected) {
      return Promise.resolve(this.socket);
    }

    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }

    const socket = io({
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
    } catch {
      return { ok: false, error: 'Could not connect to multiplayer server.' };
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
    } catch {
      return { ok: false, error: 'Could not connect to multiplayer server.' };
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
