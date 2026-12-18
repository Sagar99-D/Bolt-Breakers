import mqtt, { type MqttClient } from 'mqtt';
import { RoomSimulation, type ServerPlayer } from '../../server/simulation.ts';
import {
  WEAPON_ORDER,
  type GameMode,
  type LobbyRoomState,
  type MapId,
  type MatchType,
  type NetEnemyAttackEvent,
  type NetGrenadeExplodeEvent,
  type NetMatchEndPayload,
  type NetShotEvent,
  type NetStateSnapshot,
  type WeaponId,
} from './types';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_TOPIC_PREFIX = 'ironsector/v2/r/';
const MAX_PLAYERS = 4;

// Public TLS WebSocket (port 443) MQTT brokers so mobile 4G/5G NATs & strict firewalls
// never stall on WebRTC STUN/TURN ICE negotiation.
const RELAY_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
] as const;

export interface P2PEventHandlers {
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

type P2PMessage =
  | { type: 'join'; playerName?: string }
  | { type: 'join_ok'; playerId: string; state: LobbyRoomState; snapshot?: NetStateSnapshot }
  | { type: 'join_err'; error: string }
  | { type: 'room:state'; state: LobbyRoomState }
  | { type: 'room:notice'; message: string }
  | { type: 'room:loadout'; loadout: [WeaponId, WeaponId] }
  | { type: 'room:leave' }
  | { type: 'match:started'; lobby: LobbyRoomState; snapshot: NetStateSnapshot }
  | { type: 'room:returnedLobby'; lobby: LobbyRoomState }
  | { type: 'game:state'; snapshot: NetStateSnapshot }
  | { type: 'game:shot'; event: NetShotEvent }
  | { type: 'game:enemyAttack'; event: NetEnemyAttackEvent }
  | { type: 'game:grenadeExplode'; event: NetGrenadeExplodeEvent }
  | { type: 'game:upgraded'; weapon: WeaponId }
  | { type: 'game:hitFeedback'; hitType: 'body' | 'head'; killed: boolean }
  | { type: 'game:damaged' }
  | { type: 'game:pickup'; kind: 'health' | 'armor' | 'ammo'; notice: string }
  | { type: 'game:banner'; banner: string }
  | { type: 'match:ended'; payload: NetMatchEndPayload }
  | { type: 'player:ping' }
  | { type: 'player:pose'; x: number; y: number; z: number; yaw: number; pitch: number; reviveHeld: boolean; crouching?: boolean; lean?: number }
  | { type: 'player:fire'; ox: number; oy: number; oz: number; dx: number; dy: number; dz: number; isAiming: boolean; seenTick?: number }
  | { type: 'player:switch'; weaponId: WeaponId }
  | { type: 'player:reload' }
  | { type: 'player:grenade'; ox: number; oy: number; oz: number; dx: number; dy: number; dz: number };

interface RoomMeta {
  alive: boolean;
  hostId: string;
  ts: number;
}

interface HostEnvelope {
  h: string;
  m: P2PMessage;
}

interface ClientEnvelope {
  t: string;
  m: P2PMessage;
}

function randomToken(len = 12): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  const bytes = typeof crypto !== 'undefined' && crypto.getRandomValues
    ? crypto.getRandomValues(new Uint8Array(len))
    : null;
  for (let i = 0; i < len; i++) {
    const idx = bytes ? bytes[i] % alphabet.length : Math.floor(Math.random() * alphabet.length);
    out += alphabet[idx];
  }
  return out;
}

function sanitizeName(raw: unknown, fallbackIndex: number): string {
  if (typeof raw !== 'string') return `SOLDIER ${fallbackIndex}`;
  const cleaned = raw.replace(/[^a-zA-Z0-9 _-]/g, '').trim().slice(0, 16);
  return cleaned.length > 0 ? cleaned.toUpperCase() : `SOLDIER ${fallbackIndex}`;
}

function isValidWeaponId(v: unknown): v is WeaponId {
  return typeof v === 'string' && (WEAPON_ORDER as string[]).includes(v);
}

function isFiniteInRange(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
}

function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

function roomTopics(code: string) {
  const base = `${ROOM_TOPIC_PREFIX}${code}`;
  return {
    base,
    meta: `${base}/meta`,
    bcast: `${base}/bcast`,
    c2hWildcard: `${base}/c2h/+`,
    c2h: (clientId: string) => `${base}/c2h/${clientId}`,
    h2c: (clientId: string) => `${base}/h2c/${clientId}`,
  };
}

function safeJsonParse(buf: Uint8Array | string): unknown {
  try {
    const text = typeof buf === 'string' ? buf : new TextDecoder().decode(buf);
    if (text.length > 65536) return null;
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export class P2PRoomTransport {
  private handlers: P2PEventHandlers;
  private client: MqttClient | null = null;
  private isHost = false;
  private localId = '';
  private clientToken = '';
  private expectedHostId = '';

  // Room & host state
  private roomCode = '';
  private status: 'lobby' | 'playing' | 'ended' = 'lobby';
  private mode: GameMode = 'gun_upgrade';
  private matchType: MatchType = 'coop';
  private mapId: MapId = 'foundry';
  private sim: RoomSimulation | null = null;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private clientTokens = new Map<string, string>();
  private clientLastSeen = new Map<string, number>();
  private lastStateBroadcastAt = 0;
  private lastPoseSentAt = 0;
  private intentionalClose = false;
  private visibilityListener: (() => void) | null = null;

  constructor(handlers: P2PEventHandlers) {
    this.handlers = handlers;
  }

  public get id(): string {
    return this.localId;
  }

  public get connected(): boolean {
    if (!this.client || !this.client.connected) return false;
    return this.isHost ? Boolean(this.sim) : Boolean(this.expectedHostId);
  }

  private attachVisibilityRecovery(): void {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    this.detachVisibilityRecovery();

    const onWake = () => {
      if (this.intentionalClose || !this.client) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (!this.client.connected) {
        try {
          this.client.reconnect();
        } catch {
          // ignore
        }
      } else if (this.isHost && this.roomCode) {
        this.publishHostMeta(true);
        if (this.sim) {
          this.broadcast({ type: 'room:state', state: this.getLobbyState() }, true);
        }
      }
    };

    this.visibilityListener = onWake;
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
  }

  private detachVisibilityRecovery(): void {
    if (!this.visibilityListener) return;
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityListener);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', this.visibilityListener);
    }
    this.visibilityListener = null;
  }

  private createSimulation(mode: GameMode, matchType: MatchType, mapId: MapId): RoomSimulation {
    return new RoomSimulation(mode, matchType, {
      onState: (snapshot) => {
        this.handlers.onGameState(snapshot);
        const now = Date.now();
        if (now - this.lastStateBroadcastAt >= 35) {
          this.lastStateBroadcastAt = now;
          this.broadcast({ type: 'game:state', snapshot }, false);
        }
      },
      onShot: (event) => {
        this.handlers.onShot(event);
        this.broadcast({ type: 'game:shot', event }, false);
      },
      onEnemyAttack: (event) => {
        this.handlers.onEnemyAttack(event);
        this.broadcast({ type: 'game:enemyAttack', event }, false);
      },
      onGrenadeExplode: (event) => {
        this.handlers.onGrenadeExplode(event);
        this.broadcast({ type: 'game:grenadeExplode', event }, true);
      },
      onPlayerUpgraded: (playerId, weapon) => {
        if (playerId === this.localId) {
          this.handlers.onUpgraded(weapon);
        } else {
          this.sendToPeer(playerId, { type: 'game:upgraded', weapon }, true);
        }
      },
      onPlayerHitFeedback: (attackerId, hitType, killed) => {
        if (attackerId === this.localId) {
          this.handlers.onHitFeedback(hitType, killed);
        } else {
          this.sendToPeer(attackerId, { type: 'game:hitFeedback', hitType, killed }, true);
        }
      },
      onPlayerDamaged: (playerId) => {
        if (playerId === this.localId) {
          this.handlers.onDamaged();
        } else {
          this.sendToPeer(playerId, { type: 'game:damaged' }, true);
        }
      },
      onPickupCollected: (playerId, kind, notice) => {
        if (playerId === this.localId) {
          this.handlers.onPickup(kind, notice);
        } else {
          this.sendToPeer(playerId, { type: 'game:pickup', kind, notice }, true);
        }
      },
      onBanner: (banner) => {
        this.handlers.onBanner(banner);
        this.broadcast({ type: 'game:banner', banner }, true);
      },
      onMatchEnded: (payload) => {
        this.status = 'ended';
        this.handlers.onMatchEnded(payload);
        this.broadcast({ type: 'match:ended', payload }, true);
      },
    }, mapId);
  }

  private getLobbyState(): LobbyRoomState {
    return {
      code: this.roomCode,
      hostId: this.localId,
      status: this.status,
      mode: this.mode,
      matchType: this.matchType,
      mapId: this.mapId,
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
      crouching: false,
      lean: 0,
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
      grenades: 2,
      maxGrenades: 3,
      grenadeCooldown: 0,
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

  private publishHostMeta(alive: boolean): void {
    if (!this.client || !this.client.connected || !this.roomCode || !this.localId) return;
    const topics = roomTopics(this.roomCode);
    const meta: RoomMeta = {
      alive,
      hostId: this.localId,
      ts: Date.now(),
    };
    this.client.publish(topics.meta, JSON.stringify(meta), {
      qos: 1,
      retain: true,
    });
  }

  private broadcast(msg: P2PMessage, reliable = true): void {
    if (!this.client || !this.client.connected || !this.roomCode) return;
    const topics = roomTopics(this.roomCode);
    const env: HostEnvelope = { h: this.localId, m: msg };
    this.client.publish(topics.bcast, JSON.stringify(env), {
      qos: reliable ? 1 : 0,
    });
  }

  private sendToPeer(peerId: string, msg: P2PMessage, reliable = true): void {
    if (!this.client || !this.client.connected || !this.roomCode) return;
    const topics = roomTopics(this.roomCode);
    const env: HostEnvelope = { h: this.localId, m: msg };
    this.client.publish(topics.h2c(peerId), JSON.stringify(env), {
      qos: reliable ? 1 : 0,
    });
  }

  private sendToHost(msg: P2PMessage, reliable = false): void {
    if (!this.client || !this.client.connected || !this.roomCode || !this.localId) return;
    const topics = roomTopics(this.roomCode);
    const env: ClientEnvelope = { t: this.clientToken, m: msg };
    this.client.publish(topics.c2h(this.localId), JSON.stringify(env), {
      qos: reliable ? 1 : 0,
    });
  }

  private removeHostPlayer(senderId: string, reason?: string): void {
    this.clientTokens.delete(senderId);
    this.clientLastSeen.delete(senderId);
    if (!this.sim) return;
    const leaving = this.sim.players.get(senderId);
    if (!leaving) return;
    this.sim.players.delete(senderId);

    const lobbyState = this.getLobbyState();
    this.handlers.onLobbyState(lobbyState);
    this.broadcast({ type: 'room:state', state: lobbyState }, true);

    const notice = reason ?? `${leaving.name} left the room.`;
    this.handlers.onNotice(notice);
    this.broadcast({ type: 'room:notice', message: notice }, true);
  }

  private handleHostClientMessage(senderId: string, rawPayload: Uint8Array | string): void {
    if (!this.sim || !this.isHost) return;
    if (!/^p_[a-z0-9]{6,24}$/.test(senderId)) return;

    const parsed = safeJsonParse(rawPayload) as Partial<ClientEnvelope> | null;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.t !== 'string' || !parsed.m) {
      return;
    }

    const msg = parsed.m as P2PMessage;
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;

    if (msg.type === 'join') {
      const existingToken = this.clientTokens.get(senderId);
      if (existingToken) {
        if (existingToken !== parsed.t) return;
        // Re-acknowledge idempotent join retry
        const existingPlayer = this.sim.players.get(senderId);
        if (existingPlayer) {
          this.clientLastSeen.set(senderId, Date.now());
          this.sendToPeer(
            senderId,
            {
              type: 'join_ok',
              playerId: senderId,
              state: this.getLobbyState(),
              snapshot: this.status === 'playing' ? this.sim.getSnapshot() : undefined,
            },
            true
          );
        }
        return;
      }

      if (this.sim.players.size >= MAX_PLAYERS) {
        this.sendToPeer(
          senderId,
          {
            type: 'join_err',
            error: `Room "${this.roomCode}" is full (${MAX_PLAYERS}/${MAX_PLAYERS} players).`,
          },
          true
        );
        return;
      }

      const slot = this.findFreeSlot();
      const name = sanitizeName(msg.playerName, slot + 1);
      const player = this.makeServerPlayer(senderId, name, false, slot, this.sim);
      this.sim.players.set(senderId, player);
      this.clientTokens.set(senderId, parsed.t);
      this.clientLastSeen.set(senderId, Date.now());

      const lobbyState = this.getLobbyState();
      this.sendToPeer(
        senderId,
        {
          type: 'join_ok',
          playerId: senderId,
          state: lobbyState,
          snapshot: this.status === 'playing' ? this.sim.getSnapshot() : undefined,
        },
        true
      );

      this.handlers.onLobbyState(lobbyState);
      this.broadcast({ type: 'room:state', state: lobbyState }, true);

      const notice = `${name} joined the room.`;
      this.handlers.onNotice(notice);
      this.broadcast({ type: 'room:notice', message: notice }, true);
      return;
    }

    // All non-join messages require matching session token assigned at join
    const expectedToken = this.clientTokens.get(senderId);
    if (!expectedToken || expectedToken !== parsed.t) return;
    this.clientLastSeen.set(senderId, Date.now());

    if (msg.type === 'player:ping') {
      return;
    }
    if (msg.type === 'room:leave') {
      this.removeHostPlayer(senderId);
      return;
    }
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
      this.broadcast({ type: 'room:state', state: lobbyState }, true);
      return;
    }
    if (msg.type === 'player:pose') {
      if (this.status !== 'playing') return;
      if (
        !isFiniteInRange(msg.x, -120, 120) ||
        !isFiniteInRange(msg.y, -20, 60) ||
        !isFiniteInRange(msg.z, -120, 120) ||
        !isFiniteInRange(msg.yaw, -100, 100) ||
        !isFiniteInRange(msg.pitch, -10, 10)
      ) {
        return;
      }
      this.sim.handlePlayerPose(
        senderId,
        msg.x,
        msg.y,
        msg.z,
        msg.yaw,
        msg.pitch,
        Boolean(msg.reviveHeld),
        Boolean(msg.crouching),
        isFiniteInRange(msg.lean, -1, 1) ? msg.lean : 0
      );
      return;
    }
    if (msg.type === 'player:fire') {
      if (this.status !== 'playing') return;
      if (
        !isFiniteInRange(msg.ox, -120, 120) ||
        !isFiniteInRange(msg.oy, -20, 60) ||
        !isFiniteInRange(msg.oz, -120, 120) ||
        !isFiniteInRange(msg.dx, -2, 2) ||
        !isFiniteInRange(msg.dy, -2, 2) ||
        !isFiniteInRange(msg.dz, -2, 2)
      ) {
        return;
      }
      const seenTick =
        typeof msg.seenTick === 'number' && Number.isFinite(msg.seenTick)
          ? msg.seenTick
          : undefined;
      this.sim.handlePlayerFire(
        senderId,
        msg.ox,
        msg.oy,
        msg.oz,
        msg.dx,
        msg.dy,
        msg.dz,
        Boolean(msg.isAiming),
        seenTick
      );
      return;
    }
    if (msg.type === 'player:switch') {
      if (this.status !== 'playing' || !isValidWeaponId(msg.weaponId)) return;
      this.sim.handlePlayerSwitch(senderId, msg.weaponId);
      return;
    }
    if (msg.type === 'player:reload') {
      if (this.status !== 'playing') return;
      this.sim.handlePlayerReload(senderId);
      return;
    }
    if (msg.type === 'player:grenade') {
      if (this.status !== 'playing') return;
      if (
        !isFiniteInRange(msg.ox, -120, 120) ||
        !isFiniteInRange(msg.oy, -20, 60) ||
        !isFiniteInRange(msg.oz, -120, 120) ||
        !isFiniteInRange(msg.dx, -2, 2) ||
        !isFiniteInRange(msg.dy, -2, 2) ||
        !isFiniteInRange(msg.dz, -2, 2)
      ) {
        return;
      }
      this.sim.handlePlayerGrenade(senderId, msg.ox, msg.oy, msg.oz, msg.dx, msg.dy, msg.dz);
    }
  }

  private async connectToBrokerForHost(
    brokerUrl: string,
    code: string,
    hostId: string
  ): Promise<{ ok: boolean; client?: MqttClient; collision?: boolean }> {
    const topics = roomTopics(code);
    return await new Promise((resolve) => {
      let settled = false;
      const client = mqtt.connect(brokerUrl, {
        clientId: `${hostId}_${randomToken(4)}`,
        clean: true,
        connectTimeout: 4000,
        keepalive: 25,
        reconnectPeriod: 1500,
        will: {
          topic: topics.meta,
          payload: JSON.stringify({ alive: false, hostId, ts: Date.now() }),
          qos: 1,
          retain: true,
        },
      });

      const finish = (ok: boolean, collision = false) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        if (!ok) {
          try {
            client.end(true);
          } catch {
            // ignore
          }
          resolve({ ok: false, collision });
        } else {
          resolve({ ok: true, client });
        }
      };

      const timeout = setTimeout(() => finish(false), 4500);

      client.on('error', () => {
        if (!settled) finish(false);
      });

      client.once('connect', () => {
        let collisionDetected = false;
        const onMetaCheck = (topic: string, payload: Uint8Array) => {
          if (topic !== topics.meta) return;
          const meta = safeJsonParse(payload) as Partial<RoomMeta> | null;
          if (
            meta &&
            meta.alive === true &&
            typeof meta.ts === 'number' &&
            Date.now() - meta.ts < 60_000 &&
            meta.hostId !== hostId
          ) {
            collisionDetected = true;
          }
        };
        client.on('message', onMetaCheck);
        client.subscribe([topics.meta, topics.c2hWildcard], { qos: 1 }, (err) => {
          if (err) {
            client.off('message', onMetaCheck);
            finish(false);
            return;
          }
          setTimeout(() => {
            client.off('message', onMetaCheck);
            if (collisionDetected) {
              finish(false, true);
            } else {
              void client.unsubscribe(topics.meta);
              finish(true);
            }
          }, 260);
        });
      });
    });
  }

  public async createRoom(
    playerName: string
  ): Promise<{ ok: boolean; state?: LobbyRoomState; error?: string }> {
    this.dispose();
    this.intentionalClose = false;

    const hostId = `h_${randomToken(10)}`;

    for (const brokerUrl of RELAY_BROKERS) {
      for (let attempt = 0; attempt < 4; attempt++) {
        const code = generateRoomCode();
        const conn = await this.connectToBrokerForHost(brokerUrl, code, hostId);
        if (!conn.ok) {
          if (conn.collision) continue;
          break; // try next broker
        }

        const client = conn.client!;
        const topics = roomTopics(code);
        this.client = client;
        this.isHost = true;
        this.localId = hostId;
        this.roomCode = code;
        this.status = 'lobby';
        this.mode = 'gun_upgrade';
        this.matchType = 'coop';
        this.mapId = 'foundry';
        this.clientTokens.clear();
        this.clientLastSeen.clear();

        const sim = this.createSimulation(this.mode, this.matchType, this.mapId);
        const hostName = sanitizeName(playerName, 1);
        const hostPlayer = this.makeServerPlayer(hostId, hostName, true, 0, sim);
        sim.players.set(hostId, hostPlayer);
        this.sim = sim;

        client.on('message', (topic, payload) => {
          const prefix = `${topics.base}/c2h/`;
          if (topic.startsWith(prefix)) {
            const senderId = topic.slice(prefix.length);
            this.handleHostClientMessage(senderId, payload);
          }
        });

        client.on('connect', () => {
          if (!this.intentionalClose && this.isHost && this.roomCode === code) {
            client.subscribe(topics.c2hWildcard, { qos: 1 });
            this.publishHostMeta(true);
          }
        });

        this.publishHostMeta(true);
        this.attachVisibilityRecovery();

        this.tickTimer = setInterval(() => {
          if (this.status === 'playing' && this.sim) {
            this.sim.step(0.05);
          }
        }, 50);

        this.heartbeatTimer = setInterval(() => {
          if (this.intentionalClose || !this.isHost) return;
          this.publishHostMeta(true);
          const now = Date.now();
          for (const [peerId, seenAt] of this.clientLastSeen.entries()) {
            if (now - seenAt > 40_000) {
              this.removeHostPlayer(peerId);
            }
          }
        }, 4000);

        const state = this.getLobbyState();
        this.handlers.onLobbyState(state);
        return { ok: true, state };
      }
    }

    return {
      ok: false,
      error: 'Could not reach Cloud Relay service. Check your internet connection and try again.',
    };
  }

  private async tryJoinOnBroker(
    brokerUrl: string,
    code: string,
    playerName: string,
    clientId: string,
    clientToken: string
  ): Promise<{
    status: 'joined' | 'rejected' | 'not_found' | 'connect_failed';
    state?: LobbyRoomState;
    snapshot?: NetStateSnapshot;
    error?: string;
    client?: MqttClient;
    hostId?: string;
  }> {
    const topics = roomTopics(code);

    return await new Promise((resolve) => {
      let settled = false;
      let joinSent = false;
      let seenHostId = '';
      let seenMetaAlive: boolean | null = null;
      let retryTimer: ReturnType<typeof setTimeout> | null = null;
      let initialSendTimer: ReturnType<typeof setTimeout> | null = null;

      const client = mqtt.connect(brokerUrl, {
        clientId: `${clientId}_${randomToken(4)}`,
        clean: true,
        connectTimeout: 4000,
        keepalive: 25,
        reconnectPeriod: 1500,
        will: {
          topic: topics.c2h(clientId),
          payload: JSON.stringify({ t: clientToken, m: { type: 'room:leave' } }),
          qos: 1,
          retain: false,
        },
      });

      const cleanupPending = () => {
        clearTimeout(overallTimer);
        if (retryTimer) clearTimeout(retryTimer);
        if (initialSendTimer) clearTimeout(initialSendTimer);
      };

      const failAndClose = (
        status: 'rejected' | 'not_found' | 'connect_failed',
        error?: string
      ) => {
        if (settled) return;
        settled = true;
        cleanupPending();
        try {
          client.end(true);
        } catch {
          // ignore
        }
        resolve({ status, error });
      };

      const overallTimer = setTimeout(() => {
        failAndClose(
          seenMetaAlive ? 'rejected' : 'not_found',
          seenMetaAlive
            ? `Host did not respond for room "${code}". Ask the host to keep the lobby tab active.`
            : `Room "${code}" not found or host has left.`
        );
      }, 4500);

      const sendJoinPacket = () => {
        if (settled || !client.connected) return;
        joinSent = true;
        const env: ClientEnvelope = {
          t: clientToken,
          m: { type: 'join', playerName },
        };
        client.publish(topics.c2h(clientId), JSON.stringify(env), { qos: 1 });
      };

      client.on('error', () => {
        if (!settled) failAndClose('connect_failed');
      });

      client.on('message', (topic, payload) => {
        if (settled) return;

        if (topic === topics.meta) {
          const meta = safeJsonParse(payload) as Partial<RoomMeta> | null;
          if (!meta || typeof meta.alive !== 'boolean') return;
          if (!meta.alive) {
            seenMetaAlive = false;
            // Give a brief grace window only if we haven't already seen false from live host
            if (!joinSent) {
              failAndClose('not_found', `Room "${code}" not found or host has closed it.`);
            }
            return;
          }
          if (typeof meta.hostId === 'string' && meta.hostId.startsWith('h_')) {
            seenHostId = meta.hostId;
            seenMetaAlive = true;
            if (!joinSent) {
              sendJoinPacket();
            }
          }
          return;
        }

        if (topic === topics.h2c(clientId)) {
          const env = safeJsonParse(payload) as Partial<HostEnvelope> | null;
          if (!env || typeof env.h !== 'string' || !env.m) return;
          if (seenHostId && env.h !== seenHostId) return;
          const msg = env.m as P2PMessage;
          if (msg.type === 'join_err') {
            failAndClose('rejected', msg.error);
            return;
          }
          if (msg.type === 'join_ok') {
            settled = true;
            cleanupPending();
            resolve({
              status: 'joined',
              state: msg.state,
              snapshot: msg.snapshot,
              client,
              hostId: env.h,
            });
          }
        }
      });

      client.once('connect', () => {
        if (settled) return;
        client.subscribe([topics.meta, topics.h2c(clientId), topics.bcast], { qos: 1 }, (err) => {
          if (err) {
            failAndClose('connect_failed');
            return;
          }
          // Wait briefly for retained `meta`; if none arrives, still send `join`
          initialSendTimer = setTimeout(() => {
            if (!settled && !joinSent) {
              sendJoinPacket();
            }
          }, 350);

          retryTimer = setTimeout(() => {
            if (!settled) {
              sendJoinPacket();
            }
          }, 1600);
        });
      });
    });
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

    const clientId = `p_${randomToken(10)}`;
    const clientToken = randomToken(12);
    let lastError = `Room "${clean}" not found. Check the code and ask the host to keep the lobby open.`;
    let anyBrokerConnected = false;

    for (const brokerUrl of RELAY_BROKERS) {
      const res = await this.tryJoinOnBroker(brokerUrl, clean, playerName, clientId, clientToken);
      if (res.status !== 'connect_failed') {
        anyBrokerConnected = true;
      }

      if (res.status === 'joined' && res.client && res.state && res.hostId) {
        const client = res.client;
        const topics = roomTopics(clean);
        this.client = client;
        this.isHost = false;
        this.localId = clientId;
        this.clientToken = clientToken;
        this.expectedHostId = res.hostId;
        this.roomCode = clean;

        client.on('message', (topic, payload) => {
          if (this.intentionalClose) return;

          if (topic === topics.meta) {
            const meta = safeJsonParse(payload) as Partial<RoomMeta> | null;
            if (meta && meta.alive === false && meta.hostId === this.expectedHostId) {
              this.handlers.onDisconnect('Room host disconnected.');
              this.dispose();
            }
            return;
          }

          if (topic !== topics.bcast && topic !== topics.h2c(clientId)) return;
          const env = safeJsonParse(payload) as Partial<HostEnvelope> | null;
          if (!env || env.h !== this.expectedHostId || !env.m) return;
          const msg = env.m as P2PMessage;
          if (!msg || typeof msg !== 'object') return;

          if (msg.type === 'room:state') this.handlers.onLobbyState(msg.state);
          else if (msg.type === 'room:notice') this.handlers.onNotice(msg.message);
          else if (msg.type === 'match:started')
            this.handlers.onMatchStarted({ lobby: msg.lobby, snapshot: msg.snapshot });
          else if (msg.type === 'room:returnedLobby') this.handlers.onReturnedLobby(msg.lobby);
          else if (msg.type === 'game:state') this.handlers.onGameState(msg.snapshot);
          else if (msg.type === 'game:shot') this.handlers.onShot(msg.event);
          else if (msg.type === 'game:enemyAttack') this.handlers.onEnemyAttack(msg.event);
          else if (msg.type === 'game:grenadeExplode') this.handlers.onGrenadeExplode(msg.event);
          else if (msg.type === 'game:upgraded') this.handlers.onUpgraded(msg.weapon);
          else if (msg.type === 'game:hitFeedback')
            this.handlers.onHitFeedback(msg.hitType, msg.killed);
          else if (msg.type === 'game:damaged') this.handlers.onDamaged();
          else if (msg.type === 'game:pickup') this.handlers.onPickup(msg.kind, msg.notice);
          else if (msg.type === 'game:banner') this.handlers.onBanner(msg.banner);
          else if (msg.type === 'match:ended') this.handlers.onMatchEnded(msg.payload);
        });

        client.on('connect', () => {
          if (!this.intentionalClose && !this.isHost && this.roomCode === clean) {
            client.subscribe([topics.meta, topics.h2c(clientId), topics.bcast], { qos: 1 });
          }
        });

        this.attachVisibilityRecovery();

        this.heartbeatTimer = setInterval(() => {
          if (!this.intentionalClose && !this.isHost) {
            this.sendToHost({ type: 'player:ping' }, false);
          }
        }, 4000);

        this.handlers.onLobbyState(res.state);
        return { ok: true, state: res.state, snapshot: res.snapshot };
      }

      if (res.status === 'rejected') {
        return { ok: false, error: res.error ?? lastError };
      }
      if (res.error) {
        lastError = res.error;
      }
    }

    if (!anyBrokerConnected) {
      return {
        ok: false,
        error: 'Could not reach Cloud Relay service. Check your internet connection.',
      };
    }

    return { ok: false, error: lastError };
  }

  public setRoomConfig(mode: GameMode, matchType: MatchType, mapId: MapId): void {
    if (!this.isHost || !this.sim || this.status === 'playing') return;
    if (mode === 'gun_upgrade' || mode === 'free_loadout') this.mode = mode;
    if (matchType === 'coop' || matchType === 'deathmatch') this.matchType = matchType;
    if (mapId === 'foundry' || mapId === 'cargo_depot') this.mapId = mapId;
    this.sim.mode = this.mode;
    this.sim.matchType = this.matchType;
    this.sim.mapId = this.mapId;
    const state = this.getLobbyState();
    this.handlers.onLobbyState(state);
    this.broadcast({ type: 'room:state', state }, true);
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
      this.broadcast({ type: 'room:state', state }, true);
    } else if (!this.isHost && this.client?.connected) {
      this.sendToHost({ type: 'room:loadout', loadout: [g1, g2] }, true);
    }
  }

  public startMatch(): void {
    if (!this.isHost || !this.sim || this.status === 'playing') return;
    this.status = 'playing';
    this.sim.mode = this.mode;
    this.sim.matchType = this.matchType;
    this.sim.mapId = this.mapId;
    this.sim.start();

    const lobby = this.getLobbyState();
    const snapshot = this.sim.getSnapshot();
    this.handlers.onMatchStarted({ lobby, snapshot });
    this.broadcast({ type: 'match:started', lobby, snapshot }, true);
  }

  public returnToLobby(): void {
    if (!this.isHost || !this.sim) return;
    this.status = 'lobby';
    const lobby = this.getLobbyState();
    this.handlers.onReturnedLobby(lobby);
    this.broadcast({ type: 'room:returnedLobby', lobby }, true);
  }

  public leaveRoom(): void {
    this.intentionalClose = true;
    if (!this.isHost && this.client?.connected) {
      this.sendToHost({ type: 'room:leave' }, true);
    }
    this.dispose();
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
    if (this.isHost && this.sim && this.status === 'playing') {
      this.sim.handlePlayerPose(this.localId, x, y, z, yaw, pitch, reviveHeld, crouching, lean);
    } else if (!this.isHost && this.client?.connected) {
      const now = Date.now();
      if (!force && now - this.lastPoseSentAt < 45) return;
      this.lastPoseSentAt = now;
      this.sendToHost(
        { type: 'player:pose', x, y, z, yaw, pitch, reviveHeld, crouching, lean },
        force
      );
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
    if (this.isHost && this.sim && this.status === 'playing') {
      this.sim.handlePlayerFire(this.localId, ox, oy, oz, dx, dy, dz, isAiming, seenTick);
    } else if (!this.isHost && this.client?.connected) {
      this.sendToHost(
        { type: 'player:fire', ox, oy, oz, dx, dy, dz, isAiming, seenTick },
        true
      );
    }
  }

  public sendSwitch(weaponId: WeaponId): void {
    if (this.isHost && this.sim && this.status === 'playing') {
      this.sim.handlePlayerSwitch(this.localId, weaponId);
    } else if (!this.isHost && this.client?.connected) {
      this.sendToHost({ type: 'player:switch', weaponId }, true);
    }
  }

  public sendReload(): void {
    if (this.isHost && this.sim && this.status === 'playing') {
      this.sim.handlePlayerReload(this.localId);
    } else if (!this.isHost && this.client?.connected) {
      this.sendToHost({ type: 'player:reload' }, true);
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
    if (this.isHost && this.sim && this.status === 'playing') {
      this.sim.handlePlayerGrenade(this.localId, ox, oy, oz, dx, dy, dz);
    } else if (!this.isHost && this.client?.connected) {
      this.sendToHost({ type: 'player:grenade', ox, oy, oz, dx, dy, dz }, true);
    }
  }

  public dispose(): void {
    this.intentionalClose = true;
    this.detachVisibilityRecovery();

    if (this.tickTimer !== null) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }

    if (this.client) {
      const c = this.client;
      if (this.isHost && this.roomCode && c.connected) {
        try {
          this.publishHostMeta(false);
        } catch {
          // ignore
        }
      }
      this.client = null;
      try {
        c.end(false);
      } catch {
        // ignore
      }
    }

    this.clientTokens.clear();
    this.clientLastSeen.clear();
    this.sim = null;
    this.localId = '';
    this.clientToken = '';
    this.expectedHostId = '';
    this.roomCode = '';
    this.isHost = false;
  }
}
