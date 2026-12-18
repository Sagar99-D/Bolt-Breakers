import type { Server, Socket } from 'socket.io';
import { WEAPON_ORDER } from '../src/game/types.ts';
import type {
  GameMode,
  LobbyRoomState,
  MapId,
  MatchType,
  WeaponId,
} from '../src/game/types.ts';
import { RoomSimulation } from './simulation.ts';
import type { ServerPlayer } from './simulation.ts';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_PLAYERS = 4;

interface RoomRecord {
  code: string;
  hostId: string;
  status: 'lobby' | 'playing' | 'ended';
  mode: GameMode;
  matchType: MatchType;
  mapId: MapId;
  sim: RoomSimulation;
}

function sanitizeName(raw: unknown, fallbackIndex: number): string {
  if (typeof raw !== 'string') return `SOLDIER ${fallbackIndex}`;
  const cleaned = raw.replace(/[^a-zA-Z0-9 _-]/g, '').trim().slice(0, 16);
  return cleaned.length > 0 ? cleaned.toUpperCase() : `SOLDIER ${fallbackIndex}`;
}

function isValidWeaponId(v: unknown): v is WeaponId {
  return typeof v === 'string' && (WEAPON_ORDER as string[]).includes(v);
}

export class RoomManager {
  private io: Server;
  private rooms = new Map<string, RoomRecord>();
  private socketToRoom = new Map<string, string>();
  private tickTimer: ReturnType<typeof setInterval>;

  constructor(io: Server) {
    this.io = io;
    // 20 Hz server simulation tick
    this.tickTimer = setInterval(() => {
      for (const room of this.rooms.values()) {
        if (room.status === 'playing') {
          room.sim.step(0.05);
        }
      }
    }, 50);
  }

  private generateCode(): string {
    for (let attempt = 0; attempt < 50; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return String(Date.now()).slice(-6);
  }

  private toLobbyState(room: RoomRecord): LobbyRoomState {
    return {
      code: room.code,
      hostId: room.hostId,
      status: room.status,
      mode: room.mode,
      matchType: room.matchType,
      mapId: room.mapId,
      players: Array.from(room.sim.players.values()).map((p) => ({
        id: p.id,
        name: p.name,
        isHost: p.isHost,
        slotIndex: p.slotIndex,
        loadout: [p.loadout[0], p.loadout[1]],
      })),
    };
  }

  private createSimulation(
    code: string,
    mode: GameMode,
    matchType: MatchType,
    mapId: MapId
  ): RoomSimulation {
    return new RoomSimulation(mode, matchType, {
      onState: (snapshot) => {
        this.io.to(code).emit('game:state', snapshot);
      },
      onShot: (event) => {
        this.io.to(code).emit('game:shot', event);
      },
      onEnemyAttack: (event) => {
        this.io.to(code).emit('game:enemyAttack', event);
      },
      onGrenadeExplode: (event) => {
        this.io.to(code).emit('game:grenadeExplode', event);
      },
      onPlayerUpgraded: (playerId, weapon) => {
        this.io.to(playerId).emit('game:upgraded', { weapon });
      },
      onPlayerHitFeedback: (attackerId, hitType, killed) => {
        this.io.to(attackerId).emit('game:hitFeedback', { hitType, killed });
      },
      onPlayerDamaged: (playerId) => {
        this.io.to(playerId).emit('game:damaged');
      },
      onPickupCollected: (playerId, kind, notice) => {
        this.io.to(playerId).emit('game:pickup', { kind, notice });
      },
      onBanner: (banner) => {
        this.io.to(code).emit('game:banner', { banner });
      },
      onMatchEnded: (payload) => {
        const r = this.rooms.get(code);
        if (r) r.status = 'ended';
        this.io.to(code).emit('match:ended', payload);
      },
    }, mapId);
  }

  public attachSocket(socket: Socket): void {
    socket.on(
      'room:create',
      (
        payload: { playerName?: string } | undefined,
        ack?: (res: { ok: boolean; state?: LobbyRoomState; error?: string }) => void
      ) => {
        this.leaveCurrentRoom(socket);
        const code = this.generateCode();
        const name = sanitizeName(payload?.playerName, 1);

        const sim = this.createSimulation(code, 'gun_upgrade', 'coop', 'foundry');
        const player: ServerPlayer = {
          id: socket.id,
          name,
          isHost: true,
          slotIndex: 0,
          x: 0,
          y: 0,
          z: 13.5,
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
        sim.players.set(socket.id, player);
        sim.initPlayerState(player, 0);

        const room: RoomRecord = {
          code,
          hostId: socket.id,
          status: 'lobby',
          mode: 'gun_upgrade',
          matchType: 'coop',
          mapId: 'foundry',
          sim,
        };
        this.rooms.set(code, room);
        this.socketToRoom.set(socket.id, code);
        void socket.join(code);

        const lobby = this.toLobbyState(room);
        ack?.({ ok: true, state: lobby });
        this.io.to(code).emit('room:state', lobby);
      }
    );

    socket.on(
      'room:join',
      (
        payload: { code?: string; playerName?: string } | undefined,
        ack?: (res: { ok: boolean; state?: LobbyRoomState; snapshot?: ReturnType<RoomSimulation['getSnapshot']>; error?: string }) => void
      ) => {
        const rawCode = typeof payload?.code === 'string' ? payload.code.trim().toUpperCase() : '';
        if (!/^[A-Z0-9]{6}$/.test(rawCode)) {
          ack?.({ ok: false, error: 'Enter a valid 6-character room code.' });
          return;
        }

        const room = this.rooms.get(rawCode);
        if (!room) {
          ack?.({ ok: false, error: `Room "${rawCode}" not found. Check the code and try again.` });
          return;
        }
        if (room.sim.players.size >= MAX_PLAYERS) {
          ack?.({ ok: false, error: `Room "${rawCode}" is full (4/4 players).` });
          return;
        }

        this.leaveCurrentRoom(socket);

        // Pick unused slot index 0..3
        const usedSlots = new Set(Array.from(room.sim.players.values()).map((p) => p.slotIndex));
        let slotIndex = 0;
        while (usedSlots.has(slotIndex) && slotIndex < MAX_PLAYERS) slotIndex++;

        const name = sanitizeName(payload?.playerName, slotIndex + 1);
        const player: ServerPlayer = {
          id: socket.id,
          name,
          isHost: false,
          slotIndex,
          x: 0,
          y: 0,
          z: 13.5,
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
        room.sim.players.set(socket.id, player);
        room.sim.initPlayerState(player, slotIndex);

        this.socketToRoom.set(socket.id, rawCode);
        void socket.join(rawCode);

        const lobby = this.toLobbyState(room);
        this.io.to(rawCode).emit('room:state', lobby);
        this.io.to(rawCode).emit('room:notice', { message: `${name} joined the room.` });

        if (room.status === 'playing') {
          const snap = room.sim.getSnapshot();
          ack?.({ ok: true, state: lobby, snapshot: snap });
          socket.emit('match:started', { lobby, snapshot: snap });
        } else {
          ack?.({ ok: true, state: lobby });
        }
      }
    );

    socket.on(
      'room:config',
      (payload: { mode?: unknown; matchType?: unknown; mapId?: unknown } | undefined) => {
        const room = this.getRoomForSocket(socket.id);
        if (!room || room.hostId !== socket.id || room.status === 'playing') return;

        if (payload?.mode === 'gun_upgrade' || payload?.mode === 'free_loadout') {
          room.mode = payload.mode;
          room.sim.mode = payload.mode;
        }
        if (payload?.matchType === 'coop' || payload?.matchType === 'deathmatch') {
          room.matchType = payload.matchType;
          room.sim.matchType = payload.matchType;
        }
        if (payload?.mapId === 'foundry' || payload?.mapId === 'cargo_depot') {
          room.mapId = payload.mapId;
          room.sim.mapId = payload.mapId;
        }

        this.io.to(room.code).emit('room:state', this.toLobbyState(room));
      }
    );

    socket.on('room:loadout', (payload: { loadout?: unknown } | undefined) => {
      const room = this.getRoomForSocket(socket.id);
      if (!room) return;
      const player = room.sim.players.get(socket.id);
      if (!player) return;
      if (!Array.isArray(payload?.loadout) || payload.loadout.length !== 2) return;
      const [g1, g2] = payload.loadout;
      if (!isValidWeaponId(g1) || !isValidWeaponId(g2) || g1 === g2) return;

      player.loadout = [g1, g2];
      if (room.status === 'playing' && room.mode === 'free_loadout') {
        room.sim.initPlayerState(player, player.slotIndex);
      }
      this.io.to(room.code).emit('room:state', this.toLobbyState(room));
    });

    socket.on('room:start', () => {
      const room = this.getRoomForSocket(socket.id);
      if (!room || room.hostId !== socket.id) return;
      room.status = 'playing';
      room.sim.mode = room.mode;
      room.sim.matchType = room.matchType;
      room.sim.mapId = room.mapId;
      room.sim.start();
      const lobby = this.toLobbyState(room);
      const snapshot = room.sim.getSnapshot();
      this.io.to(room.code).emit('match:started', { lobby, snapshot });
    });

    socket.on('room:returnLobby', () => {
      const room = this.getRoomForSocket(socket.id);
      if (!room || room.hostId !== socket.id) return;
      room.status = 'lobby';
      const lobby = this.toLobbyState(room);
      this.io.to(room.code).emit('room:returnedLobby', lobby);
      this.io.to(room.code).emit('room:state', lobby);
    });

    socket.on('room:leave', () => {
      this.leaveCurrentRoom(socket);
    });

    // Gameplay events
    socket.on(
      'player:pose',
      (payload: {
        x: number;
        y: number;
        z: number;
        yaw: number;
        pitch: number;
        reviveHeld: boolean;
        crouching?: boolean;
        lean?: number;
      }) => {
        const room = this.getRoomForSocket(socket.id);
        if (!room || room.status !== 'playing') return;
        room.sim.handlePlayerPose(
          socket.id,
          payload.x,
          payload.y,
          payload.z,
          payload.yaw,
          payload.pitch,
          payload.reviveHeld,
          Boolean(payload.crouching),
          typeof payload.lean === 'number' && Number.isFinite(payload.lean) ? payload.lean : 0
        );
      }
    );

    socket.on(
      'player:fire',
      (payload: {
        ox: number;
        oy: number;
        oz: number;
        dx: number;
        dy: number;
        dz: number;
        isAiming: boolean;
        seenTick?: number;
      }) => {
        const room = this.getRoomForSocket(socket.id);
        if (!room || room.status !== 'playing') return;
        const seenTick =
          typeof payload?.seenTick === 'number' && Number.isFinite(payload.seenTick)
            ? payload.seenTick
            : undefined;
        room.sim.handlePlayerFire(
          socket.id,
          payload.ox,
          payload.oy,
          payload.oz,
          payload.dx,
          payload.dy,
          payload.dz,
          Boolean(payload.isAiming),
          seenTick
        );
      }
    );

    socket.on('player:switch', (payload: { weaponId?: unknown }) => {
      const room = this.getRoomForSocket(socket.id);
      if (!room || room.status !== 'playing') return;
      if (!isValidWeaponId(payload?.weaponId)) return;
      room.sim.handlePlayerSwitch(socket.id, payload.weaponId);
    });

    socket.on('player:reload', () => {
      const room = this.getRoomForSocket(socket.id);
      if (!room || room.status !== 'playing') return;
      room.sim.handlePlayerReload(socket.id);
    });

    socket.on(
      'player:grenade',
      (payload: {
        ox: number;
        oy: number;
        oz: number;
        dx: number;
        dy: number;
        dz: number;
      }) => {
        const room = this.getRoomForSocket(socket.id);
        if (!room || room.status !== 'playing') return;
        room.sim.handlePlayerGrenade(
          socket.id,
          payload.ox,
          payload.oy,
          payload.oz,
          payload.dx,
          payload.dy,
          payload.dz
        );
      }
    );

    socket.on('disconnect', () => {
      this.leaveCurrentRoom(socket);
    });
  }

  private getRoomForSocket(socketId: string): RoomRecord | undefined {
    const code = this.socketToRoom.get(socketId);
    return code ? this.rooms.get(code) : undefined;
  }

  private leaveCurrentRoom(socket: Socket): void {
    const code = this.socketToRoom.get(socket.id);
    if (!code) return;
    this.socketToRoom.delete(socket.id);
    void socket.leave(code);

    const room = this.rooms.get(code);
    if (!room) return;

    const leaving = room.sim.players.get(socket.id);
    const leavingName = leaving?.name ?? 'Player';
    const wasHost = room.hostId === socket.id;
    room.sim.players.delete(socket.id);

    // Delete empty rooms immediately
    if (room.sim.players.size === 0) {
      this.rooms.delete(code);
      return;
    }

    // Host migration if host left
    if (wasHost) {
      const nextHost = room.sim.players.values().next().value as ServerPlayer;
      nextHost.isHost = true;
      room.hostId = nextHost.id;
      this.io.to(code).emit('room:notice', {
        message: `${leavingName} left. ${nextHost.name} is now host.`,
      });
    } else {
      this.io.to(code).emit('room:notice', {
        message: `${leavingName} disconnected.`,
      });
    }

    this.io.to(code).emit('room:state', this.toLobbyState(room));
  }

  public dispose(): void {
    clearInterval(this.tickTimer);
  }
}
