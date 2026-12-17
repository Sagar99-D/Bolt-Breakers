import Peer, { type DataConnection } from 'peerjs';
import { RoomSimulation, type ServerPlayer } from '../../server/simulation.ts';
import {
  WEAPON_ORDER,
  type GameMode,
  type LobbyRoomState,
  type MatchType,
  type NetEnemyAttackEvent,
  type NetMatchEndPayload,
  type NetShotEvent,
  type NetStateSnapshot,
  type WeaponId,
} from './types';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_PREFIX = 'ironsector-room-';
const MAX_PLAYERS = 4;

const ICE_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

export interface P2PEventHandlers {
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

type P2PMessage =
  | { type: 'join'; playerName?: string }
  | { type: 'join_ok'; playerId: string; state: LobbyRoomState; snapshot?: NetStateSnapshot }
  | { type: 'join_err'; error: string }
  | { type: 'room:state'; state: LobbyRoomState }
  | { type: 'room:notice'; message: string }
  | { type: 'room:config'; mode: GameMode; matchType: MatchType }
  | { type: 'room:loadout'; loadout: [WeaponId, WeaponId] }
  | { type: 'room:start' }
  | { type: 'room:returnLobby' }
  | { type: 'room:leave' }
  | { type: 'match:started'; lobby: LobbyRoomState; snapshot: NetStateSnapshot }
  | { type: 'room:returnedLobby'; lobby: LobbyRoomState }
  | { type: 'game:state'; snapshot: NetStateSnapshot }
  | { type: 'game:shot'; event: NetShotEvent }
  | { type: 'game:enemyAttack'; event: NetEnemyAttackEvent }
  | { type: 'game:upgraded'; weapon: WeaponId }
  | { type: 'game:hitFeedback'; hitType: 'body' | 'head'; killed: boolean }
  | { type: 'game:damaged' }
  | { type: 'game:pickup'; kind: 'health' | 'armor' | 'ammo'; notice: string }
  | { type: 'game:banner'; banner: string }
  | { type: 'match:ended'; payload: NetMatchEndPayload }
  | { type: 'player:pose'; x: number; y: number; z: number; yaw: number; pitch: number; reviveHeld: boolean }
  | { type: 'player:fire'; ox: number; oy: number; oz: number; dx: number; dy: number; dz: number; isAiming: boolean }
  | { type: 'player:switch'; weaponId: WeaponId }
  | { type: 'player:reload' };

function sanitizeName(raw: unknown, fallbackIndex: number): string {
  if (typeof raw !== 'string') return `SOLDIER ${fallbackIndex}`;
  const cleaned = raw.replace(/[^a-zA-Z0-9 _-]/g, '').trim().slice(0, 16);
  return cleaned.length > 0 ? cleaned.toUpperCase() : `SOLDIER ${fallbackIndex}`;
}

function isValidWeaponId(v: unknown): v is WeaponId {
  return typeof v === 'string' && (WEAPON_ORDER as string[]).includes(v);
}

function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

export class P2PRoomTransport {
  private handlers: P2PEventHandlers;
  private peer: Peer | null = null;
  private isHost = false;
  private localId = '';

  // Host state
  private roomCode = '';
  private status: 'lobby' | 'playing' | 'ended' = 'lobby';
  private mode: GameMode = 'gun_upgrade';
  private matchType: MatchType = 'coop';
  private sim: RoomSimulation | null = null;
  private tickTimer: number | null = null;
  private hostConnections = new Map<string, DataConnection>();

  // Client state
  private hostConn: DataConnection | null = null;
  private intentionalClose = false;

  constructor(handlers: P2PEventHandlers) {
    this.handlers = handlers;
  }

  public get id(): string {
    return this.localId;
  }

  public get connected(): boolean {
    if (!this.peer || this.peer.destroyed) return false;
    return this.isHost ? Boolean(this.sim) : Boolean(this.hostConn?.open);
  }

  private createSimulation(mode: GameMode, matchType: MatchType): RoomSimulation {
    return new RoomSimulation(mode, matchType, {
      onState: (snapshot) => {
        this.handlers.onGameState(snapshot);
        this.broadcast({ type: 'game:state', snapshot });
      },
      onShot: (event) => {
        this.handlers.onShot(event);
        this.broadcast({ type: 'game:shot', event });
      },
      onEnemyAttack: (event) => {
        this.handlers.onEnemyAttack(event);
        this.broadcast({ type: 'game:enemyAttack', event });
      },
      onPlayerUpgraded: (playerId, weapon) => {
        if (playerId === this.localId) {
          this.handlers.onUpgraded(weapon);
        } else {
          this.sendToPeer(playerId, { type: 'game:upgraded', weapon });
        }
      },
      onPlayerHitFeedback: (attackerId, hitType, killed) => {
        if (attackerId === this.localId) {
          this.handlers.onHitFeedback(hitType, killed);
        } else {
          this.sendToPeer(attackerId, { type: 'game:hitFeedback', hitType, killed });
        }
      },
      onPlayerDamaged: (playerId) => {
        if (playerId === this.localId) {
          this.handlers.onDamaged();
        } else {
          this.sendToPeer(playerId, { type: 'game:damaged' });
        }
      },
      onPickupCollected: (playerId, kind, notice) => {
        if (playerId === this.localId) {
          this.handlers.onPickup(kind, notice);
        } else {
          this.sendToPeer(playerId, { type: 'game:pickup', kind, notice });
        }
      },
      onBanner: (banner) => {
        this.handlers.onBanner(banner);
        this.broadcast({ type: 'game:banner', banner });
      },
      onMatchEnded: (payload) => {
        this.status = 'ended';
        this.handlers.onMatchEnded(payload);
        this.broadcast({ type: 'match:ended', payload });
      },
    });
  }

  private getLobbyState(): LobbyRoomState {
    return {
      code: this.roomCode,
      hostId: this.localId,
      status: this.status,
      mode: this.mode,
      matchType: this.matchType,
      players: this.sim
        ? Array.from(this.sim.players.values()).map((p) => ({
            id: p.id,
            name: p.name,
            isHost: p.isHost,
            slotIndex: p.slotIndex,
            loadout: [p.loadout[0], p.loadout[1]],
          }))
        : [],
    };
  }

  private makeServerPlayer(
    id: string,
    name: string,
    isHost: boolean,
    slotIndex: number,
    sim: RoomSimulation
  ): ServerPlayer {
    const p: ServerPlayer = {
      id,
      name,
      isHost,
      slotIndex,
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      pitch: 0,
      activeWeapon: 'pistol',
      loadout: ['rifle', 'shotgun'],
      weapons: {} as ServerPlayer['weapons'],
      health: 100,
      maxHealth: 100,
      armor: 50,
      maxArmor: 100,
      alive: true,
      downed: false,
      respawnTimer: 0,
      reviveProgress: 0,
      reviveHeld: false,
      kills: 0,
      upgradeKills: 0,
      deaths: 0,
      headshots: 0,
      score: 0,
      fireCooldown: 0,
      isReloading: false,
      reloadTimer: 0,
      reloadDuration: 1,
    };
    sim.initPlayerState(p, slotIndex);
    return p;
  }

  private findFreeSlot(): number {
    const used = new Set(Array.from(this.sim?.players.values() ?? []).map((p) => p.slotIndex));
    for (let i = 0; i < MAX_PLAYERS; i++) {
      if (!used.has(i)) return i;
    }
    return 0;
  }

  private broadcast(msg: P2PMessage): void {
    for (const conn of this.hostConnections.values()) {
      if (conn.open) {
        conn.send(msg);
      }
    }
  }

  private sendToPeer(peerId: string, msg: P2PMessage): void {
    const conn = this.hostConnections.get(peerId);
    if (conn && conn.open) {
      conn.send(msg);
    }
  }

  private handleHostIncomingConnection(conn: DataConnection): void {
    let joined = false;

    conn.on('data', (raw) => {
      const msg = raw as P2PMessage;
      if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;
      if (!this.sim) return;

      if (msg.type === 'join') {
        if (joined) return;
        if (this.sim.players.size >= MAX_PLAYERS) {
          conn.send({
            type: 'join_err',
            error: `Room "${this.roomCode}" is full (${MAX_PLAYERS}/${MAX_PLAYERS} players).`,
          } satisfies P2PMessage);
          window.setTimeout(() => conn.close(), 150);
          return;
        }

        const slot = this.findFreeSlot();
        const name = sanitizeName(msg.playerName, slot + 1);
        const player = this.makeServerPlayer(conn.peer, name, false, slot, this.sim);
        this.sim.players.set(conn.peer, player);
        this.hostConnections.set(conn.peer, conn);
        joined = true;

        const lobbyState = this.getLobbyState();
        conn.send({
          type: 'join_ok',
          playerId: conn.peer,
          state: lobbyState,
          snapshot: this.status === 'playing' ? this.sim.getSnapshot() : undefined,
        } satisfies P2PMessage);

        this.handlers.onLobbyState(lobbyState);
        this.broadcast({ type: 'room:state', state: lobbyState });

        const notice = `${name} joined the room.`;
        this.handlers.onNotice(notice);
        this.broadcast({ type: 'room:notice', message: notice });
        return;
      }

      if (!joined) return;
      const senderId = conn.peer;

      if (msg.type === 'room:loadout') {
        const p = this.sim.players.get(senderId);
        if (!p || !Array.isArray(msg.loadout) || msg.loadout.length !== 2) return;
        const [g1, g2] = msg.loadout;
        if (!isValidWeaponId(g1) || !isValidWeaponId(g2) || g1 === g2) return;
        p.loadout = [g1, g2];
        if (this.status === 'playing' && this.mode === 'free_loadout') {
          this.sim.initPlayerState(p, p.slotIndex);
        }
        const lobbyState = this.getLobbyState();
        this.handlers.onLobbyState(lobbyState);
        this.broadcast({ type: 'room:state', state: lobbyState });
      } else if (msg.type === 'room:leave') {
        conn.close();
      } else if (msg.type === 'player:pose') {
        if (this.status !== 'playing') return;
        this.sim.handlePlayerPose(
          senderId,
          msg.x,
          msg.y,
          msg.z,
          msg.yaw,
          msg.pitch,
          Boolean(msg.reviveHeld)
        );
      } else if (msg.type === 'player:fire') {
        if (this.status !== 'playing') return;
        this.sim.handlePlayerFire(
          senderId,
          msg.ox,
          msg.oy,
          msg.oz,
          msg.dx,
          msg.dy,
          msg.dz,
          Boolean(msg.isAiming)
        );
      } else if (msg.type === 'player:switch') {
        if (this.status !== 'playing' || !isValidWeaponId(msg.weaponId)) return;
        this.sim.handlePlayerSwitch(senderId, msg.weaponId);
      } else if (msg.type === 'player:reload') {
        if (this.status !== 'playing') return;
        this.sim.handlePlayerReload(senderId);
      }
    });

    const handleClose = () => {
      if (!joined) return;
      joined = false;
      this.hostConnections.delete(conn.peer);
      if (!this.sim) return;
      const leaving = this.sim.players.get(conn.peer);
      if (!leaving) return;
      this.sim.players.delete(conn.peer);

      const lobbyState = this.getLobbyState();
      this.handlers.onLobbyState(lobbyState);
      this.broadcast({ type: 'room:state', state: lobbyState });

      const notice = `${leaving.name} left the room.`;
      this.handlers.onNotice(notice);
      this.broadcast({ type: 'room:notice', message: notice });
    };

    conn.on('close', handleClose);
    conn.on('error', handleClose);
  }

  public async createRoom(
    playerName: string
  ): Promise<{ ok: boolean; state?: LobbyRoomState; error?: string }> {
    this.dispose();
    this.intentionalClose = false;

    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generateRoomCode();
      const peerId = `${ROOM_PREFIX}${code}`;

      const result = await new Promise<{ ok: boolean; peer?: Peer; retry?: boolean; error?: string }>(
        (resolve) => {
          const peer = new Peer(peerId, {
            debug: 0,
            config: ICE_CONFIG,
          });
          const timeout = window.setTimeout(() => {
            peer.destroy();
            resolve({ ok: false, error: 'Timed out connecting to WebRTC signaling service.' });
          }, 8000);

          peer.on('open', () => {
            window.clearTimeout(timeout);
            resolve({ ok: true, peer });
          });

          peer.on('error', (err) => {
            window.clearTimeout(timeout);
            peer.destroy();
            if (err.type === 'unavailable-id') {
              resolve({ ok: false, retry: true });
            } else {
              resolve({
                ok: false,
                error: 'Could not initialize serverless multiplayer signaling.',
              });
            }
          });
        }
      );

      if (!result.ok) {
        if (result.retry) continue;
        return { ok: false, error: result.error };
      }

      const peer = result.peer!;
      this.peer = peer;
      this.isHost = true;
      this.localId = peerId;
      this.roomCode = code;
      this.status = 'lobby';
      this.mode = 'gun_upgrade';
      this.matchType = 'coop';

      const sim = this.createSimulation(this.mode, this.matchType);
      const hostName = sanitizeName(playerName, 1);
      const hostPlayer = this.makeServerPlayer(peerId, hostName, true, 0, sim);
      sim.players.set(peerId, hostPlayer);
      this.sim = sim;

      peer.on('connection', (conn) => this.handleHostIncomingConnection(conn));
      peer.on('disconnected', () => {
        if (!this.intentionalClose && !peer.destroyed) {
          try {
            peer.reconnect();
          } catch {
            // ignore
          }
        }
      });

      this.tickTimer = window.setInterval(() => {
        if (this.status === 'playing' && this.sim) {
          this.sim.step(0.05);
        }
      }, 50);

      const state = this.getLobbyState();
      this.handlers.onLobbyState(state);
      return { ok: true, state };
    }

    return { ok: false, error: 'Unable to allocate a unique room code. Please try again.' };
  }

  public async joinRoom(
    codeInput: string,
    playerName: string
  ): Promise<{
    ok: boolean;
    state?: LobbyRoomState;
    snapshot?: NetStateSnapshot;
    error?: string;
  }> {
    const clean = codeInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length !== 6) {
      return { ok: false, error: 'Enter a valid 6-character room code.' };
    }

    this.dispose();
    this.intentionalClose = false;

    return await new Promise((resolve) => {
      let settled = false;
      const peer = new Peer({
        debug: 0,
        config: ICE_CONFIG,
      });

      const finish = (res: {
        ok: boolean;
        state?: LobbyRoomState;
        snapshot?: NetStateSnapshot;
        error?: string;
      }) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        if (!res.ok) {
          this.intentionalClose = true;
          peer.destroy();
          this.peer = null;
          this.hostConn = null;
        }
        resolve(res);
      };

      const timer = window.setTimeout(() => {
        finish({
          ok: false,
          error: `Timed out joining room "${clean}". Check the code and ask the host to keep the lobby open.`,
        });
      }, 10000);

      peer.on('error', (err) => {
        if (!settled) {
          if (err.type === 'peer-unavailable') {
            finish({ ok: false, error: `Room "${clean}" not found. Check the code and try again.` });
          } else {
            finish({ ok: false, error: 'Could not connect to room host over WebRTC.' });
          }
        }
      });

      peer.on('open', (myId) => {
        this.peer = peer;
        this.isHost = false;
        this.localId = myId;

        const conn = peer.connect(`${ROOM_PREFIX}${clean}`, {
          reliable: true,
          serialization: 'json',
        });
        this.hostConn = conn;

        conn.on('open', () => {
          conn.send({ type: 'join', playerName } satisfies P2PMessage);
        });

        conn.on('data', (raw) => {
          const msg = raw as P2PMessage;
          if (!msg || typeof msg !== 'object') return;

          if (msg.type === 'join_err') {
            finish({ ok: false, error: msg.error });
            return;
          }
          if (msg.type === 'join_ok') {
            this.localId = msg.playerId;
            this.handlers.onLobbyState(msg.state);
            finish({ ok: true, state: msg.state, snapshot: msg.snapshot });
            return;
          }
          if (msg.type === 'room:state') this.handlers.onLobbyState(msg.state);
          else if (msg.type === 'room:notice') this.handlers.onNotice(msg.message);
          else if (msg.type === 'match:started')
            this.handlers.onMatchStarted({ lobby: msg.lobby, snapshot: msg.snapshot });
          else if (msg.type === 'room:returnedLobby') this.handlers.onReturnedLobby(msg.lobby);
          else if (msg.type === 'game:state') this.handlers.onGameState(msg.snapshot);
          else if (msg.type === 'game:shot') this.handlers.onShot(msg.event);
          else if (msg.type === 'game:enemyAttack') this.handlers.onEnemyAttack(msg.event);
          else if (msg.type === 'game:upgraded') this.handlers.onUpgraded(msg.weapon);
          else if (msg.type === 'game:hitFeedback')
            this.handlers.onHitFeedback(msg.hitType, msg.killed);
          else if (msg.type === 'game:damaged') this.handlers.onDamaged();
          else if (msg.type === 'game:pickup') this.handlers.onPickup(msg.kind, msg.notice);
          else if (msg.type === 'game:banner') this.handlers.onBanner(msg.banner);
          else if (msg.type === 'match:ended') this.handlers.onMatchEnded(msg.payload);
        });

        conn.on('close', () => {
          if (!settled) {
            finish({ ok: false, error: `Room "${clean}" closed before joining.` });
          } else if (!this.intentionalClose) {
            this.handlers.onDisconnect('Disconnected from room host.');
          }
        });
      });
    });
  }

  public setRoomConfig(mode: GameMode, matchType: MatchType): void {
    if (!this.isHost || !this.sim || this.status === 'playing') return;
    if (mode === 'gun_upgrade' || mode === 'free_loadout') this.mode = mode;
    if (matchType === 'coop' || matchType === 'deathmatch') this.matchType = matchType;
    this.sim.mode = this.mode;
    this.sim.matchType = this.matchType;
    const state = this.getLobbyState();
    this.handlers.onLobbyState(state);
    this.broadcast({ type: 'room:state', state });
  }

  public setLoadout(loadout: [WeaponId, WeaponId]): void {
    if (!Array.isArray(loadout) || loadout.length !== 2) return;
    const [g1, g2] = loadout;
    if (!isValidWeaponId(g1) || !isValidWeaponId(g2) || g1 === g2) return;

    if (this.isHost && this.sim) {
      const me = this.sim.players.get(this.localId);
      if (!me) return;
      me.loadout = [g1, g2];
      if (this.status === 'playing' && this.mode === 'free_loadout') {
        this.sim.initPlayerState(me, me.slotIndex);
      }
      const state = this.getLobbyState();
      this.handlers.onLobbyState(state);
      this.broadcast({ type: 'room:state', state });
    } else if (this.hostConn?.open) {
      this.hostConn.send({ type: 'room:loadout', loadout: [g1, g2] } satisfies P2PMessage);
    }
  }

  public startMatch(): void {
    if (!this.isHost || !this.sim || this.status === 'playing') return;
    this.status = 'playing';
    this.sim.mode = this.mode;
    this.sim.matchType = this.matchType;
    this.sim.start();

    const lobby = this.getLobbyState();
    const snapshot = this.sim.getSnapshot();
    this.handlers.onMatchStarted({ lobby, snapshot });
    this.broadcast({ type: 'match:started', lobby, snapshot });
  }

  public returnToLobby(): void {
    if (!this.isHost || !this.sim) return;
    this.status = 'lobby';
    const lobby = this.getLobbyState();
    this.handlers.onReturnedLobby(lobby);
    this.broadcast({ type: 'room:returnedLobby', lobby });
  }

  public leaveRoom(): void {
    this.intentionalClose = true;
    if (!this.isHost && this.hostConn?.open) {
      this.hostConn.send({ type: 'room:leave' } satisfies P2PMessage);
    }
    this.dispose();
  }

  public sendPose(
    x: number,
    y: number,
    z: number,
    yaw: number,
    pitch: number,
    reviveHeld: boolean
  ): void {
    if (this.isHost && this.sim && this.status === 'playing') {
      this.sim.handlePlayerPose(this.localId, x, y, z, yaw, pitch, reviveHeld);
    } else if (this.hostConn?.open) {
      this.hostConn.send({
        type: 'player:pose',
        x,
        y,
        z,
        yaw,
        pitch,
        reviveHeld,
      } satisfies P2PMessage);
    }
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
    if (this.isHost && this.sim && this.status === 'playing') {
      this.sim.handlePlayerFire(this.localId, ox, oy, oz, dx, dy, dz, isAiming);
    } else if (this.hostConn?.open) {
      this.hostConn.send({
        type: 'player:fire',
        ox,
        oy,
        oz,
        dx,
        dy,
        dz,
        isAiming,
      } satisfies P2PMessage);
    }
  }

  public sendSwitch(weaponId: WeaponId): void {
    if (this.isHost && this.sim && this.status === 'playing') {
      this.sim.handlePlayerSwitch(this.localId, weaponId);
    } else if (this.hostConn?.open) {
      this.hostConn.send({ type: 'player:switch', weaponId } satisfies P2PMessage);
    }
  }

  public sendReload(): void {
    if (this.isHost && this.sim && this.status === 'playing') {
      this.sim.handlePlayerReload(this.localId);
    } else if (this.hostConn?.open) {
      this.hostConn.send({ type: 'player:reload' } satisfies P2PMessage);
    }
  }

  public dispose(): void {
    this.intentionalClose = true;
    if (this.tickTimer !== null) {
      window.clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    for (const conn of this.hostConnections.values()) {
      try {
        conn.close();
      } catch {
        // ignore
      }
    }
    this.hostConnections.clear();
    if (this.hostConn) {
      try {
        this.hostConn.close();
      } catch {
        // ignore
      }
      this.hostConn = null;
    }
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
    this.sim = null;
    this.localId = '';
    this.roomCode = '';
    this.isHost = false;
  }
}
