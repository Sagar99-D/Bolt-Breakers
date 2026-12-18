import { useEffect, useState } from 'react';
import { resolveInitialRoomCode, ServerProbeResult } from '../game/netClient';
import {
  DEATHMATCH_WIN_KILLS,
  DIFFICULTY_ORDER,
  DIFFICULTY_SPECS,
  DifficultyLevel,
  GameMode,
  GameSettings,
  GUN_UPGRADE_TIERS,
  HudSnapshot,
  LobbyRoomState,
  MAP_ORDER,
  MAP_SPECS,
  MapId,
  MatchType,
  WEAPON_ORDER,
  WEAPON_SPECS,
  WeaponId,
} from '../game/types';

interface MenusProps {
  hud: HudSnapshot;
  settings: GameSettings;
  showStartSettings: boolean;
  lobby: LobbyRoomState | null;
  localPlayerId: string;
  mpNotice: string | null;
  mpServerUrl: string;
  onSetMpServerUrl: (url: string) => { ok: boolean; normalized: string; error?: string };
  onProbeMpServer: (overrideUrl?: string) => Promise<ServerProbeResult>;
  onClearMpNotice: () => void;
  onToggleStartSettings: (open: boolean) => void;
  onUpdateSettings: (next: GameSettings) => void;
  onOpenModeSelect: () => void;
  onOpenMultiplayer: () => void;
  onCreateRoom: (playerName: string) => Promise<{ ok: boolean; error?: string }>;
  onJoinRoom: (code: string, playerName: string) => Promise<{ ok: boolean; error?: string }>;
  onSetMpConfig: (mode: GameMode, matchType: MatchType, mapId: MapId) => void;
  onSetMpLoadout: (guns: [WeaponId, WeaponId]) => void;
  onStartMpMatch: () => void;
  onReturnMpToLobby: () => void;
  onLeaveMpRoom: () => void;
  onSelectMap: (mapId: MapId) => void;
  onSelectDifficulty: (diff: DifficultyLevel) => void;
  onSelectMode: (mode: GameMode) => void;
  onConfirmLoadout: (guns: [WeaponId, WeaponId]) => void;
  onOpenLoadoutFromPause: () => void;
  onOpenLoadoutFromGameOver: () => void;
  onRestartRun: () => void;
  onResume: () => void;
  onQuitToMenu: () => void;
}

const SLOT_DOT_CLASSES = ['bg-amber-400', 'bg-sky-400', 'bg-emerald-400', 'bg-purple-400'];

function SettingsBlock({
  settings,
  onChange,
}: {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
}) {
  return (
    <div className="space-y-4 border border-slate-700/80 bg-slate-900/90 p-4">
      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs font-bold tracking-wider text-slate-300 uppercase">
          <span>Aim Sensitivity</span>
          <span className="font-mono-hud text-amber-400">{settings.sensitivity.toFixed(2)}x</span>
        </div>
        <input
          type="range"
          min={0.2}
          max={2.5}
          step={0.05}
          value={settings.sensitivity}
          onChange={(e) =>
            onChange({ ...settings, sensitivity: parseFloat(e.target.value) })
          }
          className="tactical-slider w-full"
        />
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs font-bold tracking-wider text-slate-300 uppercase">
          <span>Master Volume</span>
          <span className="font-mono-hud text-amber-400">
            {Math.round(settings.volume * 100)}%
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={settings.volume}
          onChange={(e) => onChange({ ...settings, volume: parseFloat(e.target.value) })}
          className="tactical-slider w-full"
        />
      </div>

      <div className="grid grid-cols-1 gap-3 border-t border-slate-800 pt-3 sm:grid-cols-2">
        <div>
          <div className="mb-1.5 text-[11px] font-bold tracking-wider text-slate-300 uppercase">
            Touch Controls
          </div>
          <div className="grid grid-cols-3 gap-1">
            {(['auto', 'on', 'off'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onChange({ ...settings, mobileControls: mode })}
                className={`min-h-[38px] cursor-pointer border font-mono-hud text-[11px] font-bold uppercase ${
                  settings.mobileControls === mode
                    ? 'border-amber-400 bg-amber-500 text-slate-950'
                    : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-1.5 text-[11px] font-bold tracking-wider text-slate-300 uppercase">
            Mobile Auto-Fire
          </div>
          <div className="grid grid-cols-2 gap-1">
            {([false, true] as const).map((enabled) => (
              <button
                key={String(enabled)}
                type="button"
                onClick={() => onChange({ ...settings, mobileAutoFire: enabled })}
                className={`min-h-[38px] cursor-pointer border font-mono-hud text-[11px] font-bold uppercase ${
                  settings.mobileAutoFire === enabled
                    ? enabled
                      ? 'border-emerald-400 bg-emerald-500 text-slate-950'
                      : 'border-amber-400 bg-amber-500 text-slate-950'
                    : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'
                }`}
              >
                {enabled ? 'ON' : 'OFF'}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function LoadoutSelectScreen({
  initialLoadout,
  canResumeMatch,
  onConfirm,
  onBack,
}: {
  initialLoadout: [WeaponId, WeaponId];
  canResumeMatch: boolean;
  onConfirm: (guns: [WeaponId, WeaponId]) => void;
  onBack: () => void;
}) {
  const [selected, setSelected] = useState<WeaponId[]>(() => [...initialLoadout]);

  const toggleWeapon = (id: WeaponId) => {
    setSelected((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      }
      if (prev.length < 2) {
        return [...prev, id];
      }
      return [prev[0], id];
    });
  };

  const ready = selected.length === 2;

  return (
    <div className="fixed inset-0 flex flex-col justify-between overflow-y-auto bg-slate-950/75 p-6 sm:p-10">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between">
        <div>
          <div className="font-mono-hud text-xs font-bold tracking-[0.24em] text-sky-400 uppercase">
            MODE 2 // FREE LOADOUT
          </div>
          <h2 className="mt-1 text-2xl font-black tracking-wider text-white uppercase sm:text-3xl">
            SELECT ANY 2 WEAPONS
          </h2>
        </div>

        <div className="flex items-center gap-3">
          <div className="border border-slate-700 bg-slate-900/95 px-3.5 py-2 font-mono-hud text-xs font-bold text-slate-300">
            SLOTS EQUIPPED:{' '}
            <span className={ready ? 'text-emerald-400' : 'text-amber-400'}>
              {selected.length} / 2
            </span>
          </div>
          <button
            type="button"
            onClick={onBack}
            className="cursor-pointer border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-bold tracking-widest text-slate-300 uppercase hover:border-slate-500 hover:text-white"
          >
            BACK
          </button>
        </div>
      </div>

      {/* 5 Weapon Cards */}
      <div className="mx-auto my-6 grid w-full max-w-5xl grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
        {WEAPON_ORDER.map((id) => {
          const spec = WEAPON_SPECS[id];
          const slotIdx = selected.indexOf(id);
          const isSelected = slotIdx !== -1;
          const damageLabel =
            spec.pellets > 1
              ? `${spec.damage}×${spec.pellets} (${spec.damage * spec.pellets})`
              : `${spec.damage}`;

          return (
            <button
              key={id}
              type="button"
              onClick={() => toggleWeapon(id)}
              className={`flex cursor-pointer flex-col justify-between border p-4 text-left transition-colors ${
                isSelected
                  ? 'border-amber-400 bg-slate-900/95'
                  : 'border-slate-700/80 bg-slate-950/88 hover:border-slate-500'
              }`}
            >
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-mono-hud text-[11px] font-bold tracking-widest text-slate-400 uppercase">
                    {spec.shortName}
                  </span>
                  {isSelected ? (
                    <span className="bg-amber-400 px-2 py-0.5 font-mono-hud text-[10px] font-black text-slate-950 uppercase">
                      KEY {slotIdx + 1}
                    </span>
                  ) : (
                    <span className="border border-slate-700 px-2 py-0.5 font-mono-hud text-[10px] font-bold text-slate-500 uppercase">
                      PICK
                    </span>
                  )}
                </div>

                <div className="text-base font-black tracking-wide text-white uppercase">
                  {spec.name}
                </div>
                <div className="mt-1 mb-4 text-[11px] text-slate-400">{spec.roleTag}</div>
              </div>

              <div className="space-y-2 border-t border-slate-800 pt-3 font-mono-hud text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">DAMAGE</span>
                  <span className="font-bold text-rose-400">{damageLabel}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">FIRE RATE</span>
                  <span className="font-bold text-amber-300">{spec.fireRate.toFixed(1)}/s</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">ACCURACY</span>
                  <span className="font-bold text-sky-400">{spec.accuracyPct}%</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">MAGAZINE</span>
                  <span className="font-bold text-emerald-400">{spec.magSize}</span>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Bottom Launch Bar */}
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-4 border-t border-slate-800 pt-4">
        <div className="flex items-center gap-3 font-mono-hud text-xs text-slate-300">
          <span className="border border-slate-700 bg-slate-900 px-3 py-1.5">
            [1]{' '}
            <strong className="text-amber-400">
              {selected[0] ? WEAPON_SPECS[selected[0]].shortName : 'EMPTY'}
            </strong>
          </span>
          <span className="border border-slate-700 bg-slate-900 px-3 py-1.5">
            [2]{' '}
            <strong className="text-amber-400">
              {selected[1] ? WEAPON_SPECS[selected[1]].shortName : 'EMPTY'}
            </strong>
          </span>
          <span className="hidden text-slate-400 sm:inline">
            SWITCH WITH KEYS 1 &amp; 2 OR MOUSE WHEEL
          </span>
        </div>

        <button
          type="button"
          disabled={!ready}
          onClick={() => {
            if (ready) onConfirm([selected[0], selected[1]]);
          }}
          className={`px-8 py-3.5 text-sm font-black tracking-[0.2em] uppercase transition-colors ${
            ready
              ? 'cursor-pointer bg-amber-500 text-slate-950 hover:bg-amber-400'
              : 'cursor-not-allowed bg-slate-800 text-slate-500'
          }`}
        >
          {canResumeMatch ? 'APPLY LOADOUT & RESUME' : 'DEPLOY WITH LOADOUT'}
        </button>
      </div>
    </div>
  );
}

function MultiplayerEntryScreen({
  notice,
  serverUrl,
  onSetServerUrl,
  onProbeServer,
  onClearNotice,
  onCreateRoom,
  onJoinRoom,
  onBack,
}: {
  notice: string | null;
  serverUrl: string;
  onSetServerUrl: (url: string) => { ok: boolean; normalized: string; error?: string };
  onProbeServer: (overrideUrl?: string) => Promise<ServerProbeResult>;
  onClearNotice: () => void;
  onCreateRoom: (playerName: string) => Promise<{ ok: boolean; error?: string }>;
  onJoinRoom: (code: string, playerName: string) => Promise<{ ok: boolean; error?: string }>;
  onBack: () => void;
}) {
  const [playerName, setPlayerName] = useState('OPERATOR');
  const [joinCode, setJoinCode] = useState(() => resolveInitialRoomCode());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'create' | 'join' | 'probe' | null>(null);
  const [probe, setProbe] = useState<ServerProbeResult | null>(null);
  const [showServerPanel, setShowServerPanel] = useState(false);
  const [draftUrl, setDraftUrl] = useState(serverUrl);
  const [serverMsg, setServerMsg] = useState<string | null>(null);

  useEffect(() => {
    setDraftUrl(serverUrl);
  }, [serverUrl]);

  useEffect(() => {
    let active = true;
    void onProbeServer().then((res) => {
      if (!active) return;
      setProbe(res);
    });
    return () => {
      active = false;
    };
  }, [serverUrl, onProbeServer]);

  const handleSaveServerUrl = async () => {
    setServerMsg(null);
    setError(null);
    const saved = onSetServerUrl(draftUrl);
    if (!saved.ok) {
      setServerMsg(saved.error ?? 'Invalid server URL.');
      return;
    }
    setBusy('probe');
    const res = await onProbeServer(saved.normalized);
    setBusy(null);
    setProbe(res);
    if (res.mode === 'socketio' && res.multiplayer) {
      setServerMsg('Connected! Dedicated Socket.IO server is online and ready.');
    } else if (!saved.normalized) {
      setServerMsg('Switched back to automatic Serverless P2P / default server.');
    } else {
      setServerMsg(
        'Server did not respond with Socket.IO multiplayer at /api/health. Clear URL to use Cloud P2P.'
      );
    }
  };

  const handleCreate = async () => {
    setError(null);
    onClearNotice();
    setBusy('create');
    const res = await onCreateRoom(playerName);
    setBusy(null);
    if (!res.ok) {
      setError(res.error ?? 'Unable to create room.');
    }
  };

  const handleJoin = async () => {
    const clean = joinCode.trim().toUpperCase();
    if (clean.length !== 6) {
      setError('Enter a valid 6-character room code.');
      return;
    }
    setError(null);
    onClearNotice();
    setBusy('join');
    const res = await onJoinRoom(clean, playerName);
    setBusy(null);
    if (!res.ok) {
      setError(res.error ?? 'Unable to join room.');
    }
  };

  const alertMsg = error ?? notice;
  const statusLabel = !probe
    ? 'CHECKING...'
    : probe.mode === 'p2p'
      ? 'CLOUD RELAY READY'
      : 'SERVER ONLINE';

  return (
    <div className="fixed inset-0 flex overflow-y-auto bg-slate-950/76 p-4 sm:p-10">
      <div className="mx-auto my-auto w-full max-w-3xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-mono-hud text-xs font-bold tracking-[0.24em] text-sky-400 uppercase">
              PRIVATE SQUAD NETWORK
            </div>
            <h2 className="mt-1 text-3xl font-black tracking-wider text-white uppercase">
              ONLINE MULTIPLAYER
            </h2>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowServerPanel((v) => !v)}
              className={`cursor-pointer border px-3.5 py-2 font-mono-hud text-xs font-bold tracking-wider uppercase ${
                probe?.multiplayer
                  ? 'border-emerald-500/60 bg-emerald-950/40 text-emerald-300'
                  : 'border-amber-400/70 bg-amber-950/50 text-amber-300'
              }`}
            >
              {statusLabel}
            </button>
            <button
              type="button"
              onClick={onBack}
              className="cursor-pointer border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-bold tracking-widest text-slate-300 uppercase hover:border-slate-500 hover:text-white"
            >
              BACK
            </button>
          </div>
        </div>

        {showServerPanel && (
          <div className="mb-5 border border-slate-700 bg-slate-950/95 p-4">
            <div className="mb-1 font-mono-hud text-xs font-bold tracking-wider text-sky-400 uppercase">
              CONNECTION MODE //{' '}
              {probe?.mode === 'p2p' ? 'SERVERLESS CLOUD RELAY (WSS)' : 'DEDICATED SOCKET.IO'}
            </div>
            <p className="mb-3 text-xs leading-relaxed text-slate-300">
              {probe?.mode === 'p2p'
                ? 'Running in automatic Serverless Cloud Relay mode (TLS port 443) — works on Vercel and mobile 4G/5G networks with zero external server required. Optionally paste a dedicated Node.js server URL below.'
                : 'Connected to a dedicated Node.js + Socket.IO server. Clear or change the URL below at any time.'}
            </p>
            <div className="flex flex-wrap gap-2">
              <input
                type="url"
                value={draftUrl}
                onChange={(e) => {
                  setDraftUrl(e.target.value);
                  setServerMsg(null);
                }}
                placeholder="Optional: https://your-node-server.onrender.com"
                className="min-w-[220px] flex-1 border border-slate-700 bg-slate-900 px-3 py-2 font-mono-hud text-xs text-white outline-none focus:border-amber-400"
              />
              <button
                type="button"
                disabled={busy === 'probe'}
                onClick={handleSaveServerUrl}
                className="cursor-pointer bg-amber-500 px-4 py-2 font-mono-hud text-xs font-black tracking-wider text-slate-950 uppercase hover:bg-amber-400 disabled:opacity-60"
              >
                {busy === 'probe' ? 'CHECKING...' : 'SAVE & TEST'}
              </button>
              {serverUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftUrl('');
                    onSetServerUrl('');
                    setServerMsg('Switched back to default mode.');
                  }}
                  className="cursor-pointer border border-slate-700 bg-slate-900 px-3 py-2 font-mono-hud text-xs font-bold text-slate-300 uppercase hover:text-white"
                >
                  USE AUTO
                </button>
              )}
            </div>
            {serverMsg && (
              <div className="mt-2 font-mono-hud text-[11px] font-bold text-emerald-400">
                {serverMsg}
              </div>
            )}
          </div>
        )}

        {alertMsg && (
          <div className="mb-5 border border-rose-500/80 bg-rose-950/85 px-4 py-3 font-mono-hud text-xs font-bold tracking-wider text-rose-200 uppercase">
            {alertMsg}
          </div>
        )}

        {/* Callsign Input */}
        <div className="mb-5 border border-slate-700/80 bg-slate-950/92 p-5">
          <label
            htmlFor="mp-callsign"
            className="mb-2 block font-mono-hud text-xs font-bold tracking-widest text-slate-400 uppercase"
          >
            OPERATOR CALLSIGN (MAX 16)
          </label>
          <input
            id="mp-callsign"
            type="text"
            maxLength={16}
            value={playerName}
            onChange={(e) => setPlayerName(e.target.value)}
            placeholder="OPERATOR"
            className="w-full border border-slate-700 bg-slate-900 px-4 py-3 font-mono-hud text-sm font-bold tracking-wider text-white uppercase outline-none focus:border-amber-400"
          />
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {/* Create Room */}
          <div className="flex flex-col justify-between border border-amber-500/60 bg-slate-950/92 p-6">
            <div>
              <div className="mb-2 font-mono-hud text-xs font-bold tracking-[0.22em] text-amber-400 uppercase">
                HOST SQUAD
              </div>
              <h3 className="mb-2 text-2xl font-black tracking-wide text-white uppercase">
                CREATE ROOM
              </h3>
              <p className="mb-6 text-sm leading-relaxed text-slate-300">
                Generate a private 6-character room code for up to 4 players. Pick Co-op Waves or
                40-kill Deathmatch in the lobby.
              </p>
            </div>
            <button
              type="button"
              disabled={busy !== null}
              onClick={handleCreate}
              className="w-full cursor-pointer bg-amber-500 py-3.5 text-sm font-black tracking-[0.2em] text-slate-950 uppercase transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy === 'create' ? 'CREATING...' : 'CREATE ROOM'}
            </button>
          </div>

          {/* Join Room */}
          <div className="flex flex-col justify-between border border-sky-500/60 bg-slate-950/92 p-6">
            <div>
              <div className="mb-2 font-mono-hud text-xs font-bold tracking-[0.22em] text-sky-400 uppercase">
                ENTER CODE
              </div>
              <h3 className="mb-2 text-2xl font-black tracking-wide text-white uppercase">
                JOIN ROOM
              </h3>
              <p className="mb-4 text-sm leading-relaxed text-slate-300">
                Type your friend&apos;s 6-character room code to enter their lobby.
              </p>
              <input
                type="text"
                maxLength={6}
                value={joinCode}
                onChange={(e) => {
                  setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
                  setError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && busy === null) {
                    void handleJoin();
                  }
                }}
                placeholder="ABC123"
                className="mb-4 w-full border border-slate-700 bg-slate-900 px-4 py-3 text-center font-mono-hud text-xl font-black tracking-[0.35em] text-sky-300 uppercase outline-none focus:border-sky-400"
              />
            </div>
            <button
              type="button"
              disabled={busy !== null}
              onClick={handleJoin}
              className="w-full cursor-pointer bg-sky-500 py-3.5 text-sm font-black tracking-[0.2em] text-slate-950 uppercase transition-colors hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy === 'join' ? 'JOINING...' : 'JOIN ROOM'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function MultiplayerLobbyScreen({
  lobby,
  localPlayerId,
  notice,
  serverUrl,
  onSetConfig,
  onSetLoadout,
  onStartMatch,
  onLeaveRoom,
}: {
  lobby: LobbyRoomState;
  localPlayerId: string;
  notice: string | null;
  serverUrl: string;
  onSetConfig: (mode: GameMode, matchType: MatchType, mapId: MapId) => void;
  onSetLoadout: (guns: [WeaponId, WeaponId]) => void;
  onStartMatch: () => void;
  onLeaveRoom: () => void;
}) {
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const me = lobby.players.find((p) => p.id === localPlayerId);
  const isHost = lobby.hostId === localPlayerId;
  const myLoadout: [WeaponId, WeaponId] = me?.loadout ?? ['rifle', 'shotgun'];

  const handleCopyCode = () => {
    try {
      void navigator.clipboard.writeText(lobby.code);
      setCopied('code');
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      // ignore clipboard restriction
    }
  };

  const handleCopyInviteLink = () => {
    try {
      const url = new URL(window.location.origin + window.location.pathname);
      url.searchParams.set('room', lobby.code);
      if (serverUrl) {
        url.searchParams.set('server', serverUrl);
      }
      void navigator.clipboard.writeText(url.toString());
      setCopied('link');
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      // ignore
    }
  };

  const toggleLobbyGun = (id: WeaponId) => {
    if (myLoadout.includes(id)) return;
    onSetLoadout([myLoadout[1], id]);
  };

  return (
    <div className="fixed inset-0 flex flex-col justify-between overflow-y-auto bg-slate-950/78 p-6 sm:p-10">
      {/* Top Bar with Room Code + Copy */}
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <div className="font-mono-hud text-xs font-bold tracking-[0.24em] text-sky-400 uppercase">
            PRIVATE MULTIPLAYER LOBBY
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <span className="font-mono-hud text-3xl font-black tracking-[0.25em] text-amber-400">
              {lobby.code}
            </span>
            <button
              type="button"
              onClick={handleCopyCode}
              className="cursor-pointer border border-amber-500/70 bg-slate-900 px-3.5 py-1.5 font-mono-hud text-xs font-bold tracking-widest text-amber-300 uppercase hover:bg-amber-500 hover:text-slate-950"
            >
              {copied === 'code' ? 'COPIED!' : 'COPY CODE'}
            </button>
            <button
              type="button"
              onClick={handleCopyInviteLink}
              className="cursor-pointer border border-sky-500/70 bg-slate-900 px-3.5 py-1.5 font-mono-hud text-xs font-bold tracking-widest text-sky-300 uppercase hover:bg-sky-500 hover:text-slate-950"
            >
              {copied === 'link' ? 'LINK COPIED!' : 'COPY INVITE LINK'}
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onLeaveRoom}
          className="cursor-pointer border border-rose-500/70 bg-slate-900 px-4 py-2 text-xs font-bold tracking-widest text-rose-300 uppercase hover:bg-rose-950"
        >
          LEAVE ROOM
        </button>
      </div>

      {notice && (
        <div className="mx-auto mt-3 w-full max-w-5xl border border-amber-500/60 bg-slate-900/95 px-4 py-2 font-mono-hud text-xs font-bold tracking-wider text-amber-300 uppercase">
          {notice}
        </div>
      )}

      <div className="mx-auto my-5 grid w-full max-w-5xl grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Roster (Left 5 cols) */}
        <div className="border border-slate-700/80 bg-slate-950/92 p-5 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <span className="font-mono-hud text-xs font-bold tracking-widest text-slate-400 uppercase">
              SQUAD ROSTER
            </span>
            <span className="font-mono-hud text-xs font-bold text-sky-400">
              {lobby.players.length} / 4 PLAYERS
            </span>
          </div>

          <div className="space-y-2.5">
            {lobby.players.map((p) => {
              const isMe = p.id === localPlayerId;
              const dotClass = SLOT_DOT_CLASSES[p.slotIndex % SLOT_DOT_CLASSES.length];
              return (
                <div
                  key={p.id}
                  className={`flex items-center justify-between border px-3.5 py-3 ${
                    isMe ? 'border-amber-400/70 bg-slate-900' : 'border-slate-800 bg-slate-900/60'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className={`h-2.5 w-2.5 ${dotClass}`} />
                    <span className="font-mono-hud text-sm font-bold text-white">{p.name}</span>
                    {isMe && (
                      <span className="border border-slate-600 px-1.5 py-0.5 font-mono-hud text-[9px] font-bold text-slate-300">
                        YOU
                      </span>
                    )}
                    {p.isHost && (
                      <span className="bg-amber-400 px-1.5 py-0.5 font-mono-hud text-[9px] font-black text-slate-950">
                        HOST
                      </span>
                    )}
                  </div>
                  <div className="font-mono-hud text-[10px] text-slate-400">
                    {lobby.mode === 'free_loadout'
                      ? `${WEAPON_SPECS[p.loadout[0]].shortName} / ${WEAPON_SPECS[p.loadout[1]].shortName}`
                      : 'PISTOL START'}
                  </div>
                </div>
              );
            })}

            {Array.from({ length: Math.max(0, 4 - lobby.players.length) }).map((_, i) => (
              <div
                key={`empty-${i}`}
                className="border border-dashed border-slate-800 px-3.5 py-3 font-mono-hud text-xs text-slate-600 uppercase"
              >
                OPEN SLOT — SHARE CODE {lobby.code}
              </div>
            ))}
          </div>
        </div>

        {/* Host Config & Weapon Selection (Right 7 cols) */}
        <div className="space-y-4 border border-slate-700/80 bg-slate-950/92 p-5 lg:col-span-7">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="font-mono-hud text-xs font-bold tracking-widest text-slate-400 uppercase">
                MATCH TYPE
              </span>
              {!isHost && (
                <span className="font-mono-hud text-[10px] text-slate-500 uppercase">
                  HOST CONTROLLED
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={!isHost}
                onClick={() => onSetConfig(lobby.mode, 'coop', lobby.mapId)}
                className={`border p-3 text-left transition-colors ${
                  lobby.matchType === 'coop'
                    ? 'border-emerald-400 bg-emerald-950/45 text-white'
                    : 'border-slate-800 bg-slate-900/70 text-slate-400'
                } ${isHost ? 'cursor-pointer hover:border-slate-500' : 'cursor-default'}`}
              >
                <div className="font-mono-hud text-xs font-black tracking-wider uppercase">
                  CO-OP WAVES
                </div>
                <div className="mt-1 text-[11px] text-slate-300">
                  Fight robot waves together. Hold [E] to revive downed teammates.
                </div>
              </button>

              <button
                type="button"
                disabled={!isHost}
                onClick={() => onSetConfig(lobby.mode, 'deathmatch', lobby.mapId)}
                className={`border p-3 text-left transition-colors ${
                  lobby.matchType === 'deathmatch'
                    ? 'border-rose-400 bg-rose-950/45 text-white'
                    : 'border-slate-800 bg-slate-900/70 text-slate-400'
                } ${isHost ? 'cursor-pointer hover:border-slate-500' : 'cursor-default'}`}
              >
                <div className="font-mono-hud text-xs font-black tracking-wider uppercase">
                  DEATHMATCH
                </div>
                <div className="mt-1 text-[11px] text-slate-300">
                  PvP combat. 3s respawn. First player to {DEATHMATCH_WIN_KILLS} kills wins.
                </div>
              </button>
            </div>
          </div>

          <div>
            <div className="mb-2 font-mono-hud text-xs font-bold tracking-widest text-slate-400 uppercase">
              WEAPON MODE
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={!isHost}
                onClick={() => onSetConfig('gun_upgrade', lobby.matchType, lobby.mapId)}
                className={`border p-3 text-left transition-colors ${
                  lobby.mode === 'gun_upgrade'
                    ? 'border-amber-400 bg-amber-950/35 text-white'
                    : 'border-slate-800 bg-slate-900/70 text-slate-400'
                } ${isHost ? 'cursor-pointer hover:border-slate-500' : 'cursor-default'}`}
              >
                <div className="font-mono-hud text-xs font-black tracking-wider uppercase">
                  GUN UPGRADE
                </div>
                <div className="mt-1 text-[11px] text-slate-300">
                  Auto-upgrade Pistol → Sniper on kills. Dying resets to Pistol.
                </div>
              </button>

              <button
                type="button"
                disabled={!isHost}
                onClick={() => onSetConfig('free_loadout', lobby.matchType, lobby.mapId)}
                className={`border p-3 text-left transition-colors ${
                  lobby.mode === 'free_loadout'
                    ? 'border-sky-400 bg-sky-950/35 text-white'
                    : 'border-slate-800 bg-slate-900/70 text-slate-400'
                } ${isHost ? 'cursor-pointer hover:border-slate-500' : 'cursor-default'}`}
              >
                <div className="font-mono-hud text-xs font-black tracking-wider uppercase">
                  FREE LOADOUT
                </div>
                <div className="mt-1 text-[11px] text-slate-300">
                  Every player picks any 2 guns below and switches with 1 &amp; 2.
                </div>
              </button>
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between font-mono-hud text-xs font-bold tracking-widest uppercase">
              <span className="text-slate-400">ARENA MAP</span>
              <span className="text-amber-400">{MAP_SPECS[lobby.mapId].name}</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {MAP_ORDER.map((mId) => {
                const mSpec = MAP_SPECS[mId];
                const selected = lobby.mapId === mId;
                return (
                  <button
                    key={mId}
                    type="button"
                    disabled={!isHost}
                    onClick={() => onSetConfig(lobby.mode, lobby.matchType, mId)}
                    className={`border p-3 text-left transition-colors ${
                      selected
                        ? 'border-sky-400 bg-sky-950/40 text-white'
                        : 'border-slate-800 bg-slate-900/70 text-slate-400'
                    } ${isHost ? 'cursor-pointer hover:border-slate-500' : 'cursor-default'}`}
                  >
                    <div className="flex items-center justify-between font-mono-hud text-xs font-black tracking-wider uppercase">
                      <span>{mSpec.name}</span>
                      <span className={selected ? 'text-sky-300' : 'text-slate-500'}>
                        {mSpec.tagline}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-300">{mSpec.description}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {lobby.mode === 'free_loadout' && (
            <div>
              <div className="mb-2 flex items-center justify-between font-mono-hud text-xs font-bold tracking-widest text-sky-400 uppercase">
                <span>YOUR 2 GUNS (KEYS 1 &amp; 2)</span>
                <span className="text-slate-300">
                  {WEAPON_SPECS[myLoadout[0]].shortName} + {WEAPON_SPECS[myLoadout[1]].shortName}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {WEAPON_ORDER.map((id) => {
                  const sp = WEAPON_SPECS[id];
                  const slot = myLoadout.indexOf(id);
                  const active = slot !== -1;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => toggleLobbyGun(id)}
                      className={`cursor-pointer border p-2 text-left transition-colors ${
                        active
                          ? 'border-amber-400 bg-slate-900 text-white'
                          : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-center justify-between font-mono-hud text-[10px] font-bold">
                        <span>{sp.shortName}</span>
                        {active && <span className="text-amber-400">#{slot + 1}</span>}
                      </div>
                      <div className="mt-1 font-mono-hud text-[9px] text-slate-400">
                        DMG {sp.pellets > 1 ? `${sp.damage}×${sp.pellets}` : sp.damage} · MAG{' '}
                        {sp.magSize}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Launch */}
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between border-t border-slate-800 pt-4">
        <div className="font-mono-hud text-xs text-slate-400 uppercase">
          HOLD TAB IN-GAME FOR SCOREBOARD
        </div>
        {isHost ? (
          <button
            type="button"
            onClick={onStartMatch}
            className="cursor-pointer bg-amber-500 px-8 py-3.5 text-sm font-black tracking-[0.2em] text-slate-950 uppercase transition-colors hover:bg-amber-400"
          >
            START MATCH
          </button>
        ) : (
          <div className="border border-slate-700 bg-slate-900 px-6 py-3 font-mono-hud text-xs font-bold tracking-[0.18em] text-amber-300 uppercase">
            WAITING FOR HOST TO START...
          </div>
        )}
      </div>
    </div>
  );
}

export function Menus({
  hud,
  settings,
  showStartSettings,
  lobby,
  localPlayerId,
  mpNotice,
  mpServerUrl,
  onSetMpServerUrl,
  onProbeMpServer,
  onClearMpNotice,
  onToggleStartSettings,
  onUpdateSettings,
  onOpenModeSelect,
  onOpenMultiplayer,
  onCreateRoom,
  onJoinRoom,
  onSetMpConfig,
  onSetMpLoadout,
  onStartMpMatch,
  onReturnMpToLobby,
  onLeaveMpRoom,
  onSelectMap,
  onSelectDifficulty,
  onSelectMode,
  onConfirmLoadout,
  onOpenLoadoutFromPause,
  onOpenLoadoutFromGameOver,
  onRestartRun,
  onResume,
  onQuitToMenu,
}: MenusProps) {
  if (hud.phase === 'playing') return null;

  if (hud.phase === 'menu') {
    return (
      <div className="fixed inset-0 flex flex-col justify-between overflow-y-auto bg-slate-950/50 p-5 sm:p-12">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-mono-hud text-[11px] font-bold tracking-[0.25em] text-amber-400 uppercase sm:text-xs">
            COMBAT ARENA // ZERO-ASSET WEBGL
          </div>
          {hud.highScore > 0 && (
            <div className="border border-slate-700 bg-slate-950/85 px-3.5 py-1.5 font-mono-hud text-xs font-bold tracking-wider text-slate-200">
              BEST SCORE: <span className="text-amber-400">{hud.highScore.toLocaleString()}</span>
            </div>
          )}
        </div>

        <div className="my-auto max-w-xl py-4">
          <svg
            viewBox="0 0 540 120"
            className="mb-4 w-full max-w-[480px]"
            role="img"
            aria-label="IRON SECTOR"
          >
            <path d="M0 14 L24 14 L14 106 L0 106 Z" fill="#f59e0b" />
            <text
              x="36"
              y="72"
              fill="#f8fafc"
              fontSize="60"
              fontWeight="900"
              letterSpacing="6"
              fontFamily="'Bahnschrift', 'Segoe UI', sans-serif"
            >
              IRON SECTOR
            </text>
            <text
              x="38"
              y="102"
              fill="#94a3b8"
              fontSize="17"
              fontWeight="700"
              letterSpacing="7"
              fontFamily="'Consolas', monospace"
            >
              TACTICAL ROBOTIC ARENA
            </text>
          </svg>

          <p className="mb-6 max-w-md text-sm leading-relaxed text-slate-300">
            Hold the courtyard solo against escalating robot waves or squad up online in Co-op and
            Deathmatch rooms.
          </p>

          <div className="mb-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onOpenModeSelect}
              className="min-h-[44px] cursor-pointer bg-amber-500 px-6 py-3 text-sm font-black tracking-[0.2em] text-slate-950 uppercase transition-colors hover:bg-amber-400 sm:px-7 sm:py-3.5"
            >
              SINGLE PLAYER
            </button>
            <button
              type="button"
              onClick={onOpenMultiplayer}
              className="min-h-[44px] cursor-pointer bg-sky-500 px-6 py-3 text-sm font-black tracking-[0.2em] text-slate-950 uppercase transition-colors hover:bg-sky-400 sm:px-7 sm:py-3.5"
            >
              MULTIPLAYER
            </button>
            <button
              type="button"
              onClick={() => onToggleStartSettings(!showStartSettings)}
              className="min-h-[44px] cursor-pointer border border-slate-600 bg-slate-900/90 px-5 py-3 text-xs font-bold tracking-[0.18em] text-slate-200 uppercase transition-colors hover:border-amber-400 hover:text-white sm:py-3.5"
            >
              {showStartSettings ? 'CLOSE SETTINGS' : 'SETTINGS'}
            </button>
          </div>

          {showStartSettings && (
            <div className="max-w-md">
              <SettingsBlock settings={settings} onChange={onUpdateSettings} />
            </div>
          )}
        </div>

        <div className="font-mono-hud text-[11px] tracking-wider text-slate-300/90 uppercase sm:text-xs">
          {hud.touchActive
            ? 'Left Stick Move/Sprint · Right Drag Aim · Fire Shoot & Track · Aim Scope · Q/E Peek · Frag Grenade'
            : 'WASD Move · Space Jump · Shift Sprint · C/Ctrl Crouch · Q/E Peek · LMB Fire · RMB Aim · R Reload · G Grenade · Tab Scoreboard'}
        </div>
      </div>
    );
  }

  if (hud.phase === 'mp_menu') {
    return (
      <MultiplayerEntryScreen
        notice={mpNotice}
        serverUrl={mpServerUrl}
        onSetServerUrl={onSetMpServerUrl}
        onProbeServer={onProbeMpServer}
        onClearNotice={onClearMpNotice}
        onCreateRoom={onCreateRoom}
        onJoinRoom={onJoinRoom}
        onBack={onQuitToMenu}
      />
    );
  }

  if (hud.phase === 'mp_lobby' && lobby) {
    return (
      <MultiplayerLobbyScreen
        lobby={lobby}
        localPlayerId={localPlayerId}
        notice={mpNotice}
        serverUrl={mpServerUrl}
        onSetConfig={onSetMpConfig}
        onSetLoadout={onSetMpLoadout}
        onStartMatch={onStartMpMatch}
        onLeaveRoom={onLeaveMpRoom}
      />
    );
  }

  if (hud.phase === 'mode_select') {
    return (
      <div className="fixed inset-0 flex overflow-y-auto bg-slate-950/74 p-4 sm:p-10">
        <div className="mx-auto my-auto w-full max-w-4xl">
          <div className="mb-5 flex items-center justify-between">
            <div>
              <div className="font-mono-hud text-xs font-bold tracking-[0.24em] text-amber-400 uppercase">
                SINGLE PLAYER // MISSION BRIEFING
              </div>
              <h2 className="mt-1 text-3xl font-black tracking-wider text-white uppercase">
                DIFFICULTY &amp; COMBAT MODE
              </h2>
            </div>
            <button
              type="button"
              onClick={onQuitToMenu}
              className="cursor-pointer border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-bold tracking-widest text-slate-300 uppercase hover:border-slate-500 hover:text-white"
            >
              BACK
            </button>
          </div>

          {/* Difficulty Selector (Easy / Normal / Hard) */}
          <div className="mb-5 border border-slate-700/80 bg-slate-950/92 p-4">
            <div className="mb-2.5 flex items-center justify-between font-mono-hud text-xs font-bold tracking-widest uppercase">
              <span className="text-slate-400">SELECT DIFFICULTY</span>
              <span className="text-amber-400">
                ACTIVE: {DIFFICULTY_SPECS[hud.difficulty].label}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {DIFFICULTY_ORDER.map((diffId) => {
                const spec = DIFFICULTY_SPECS[diffId];
                const active = hud.difficulty === diffId;
                const activeStyle =
                  diffId === 'easy'
                    ? 'border-emerald-400 bg-emerald-950/45 text-white'
                    : diffId === 'hard'
                      ? 'border-rose-400 bg-rose-950/45 text-white'
                      : 'border-amber-400 bg-amber-950/35 text-white';
                const tagColor =
                  diffId === 'easy'
                    ? 'text-emerald-400'
                    : diffId === 'hard'
                      ? 'text-rose-400'
                      : 'text-amber-400';

                return (
                  <button
                    key={diffId}
                    type="button"
                    onClick={() => onSelectDifficulty(diffId)}
                    className={`cursor-pointer border p-3.5 text-left transition-colors ${
                      active
                        ? activeStyle
                        : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono-hud text-sm font-black tracking-wider uppercase">
                        {spec.label}
                      </span>
                      <span className={`font-mono-hud text-[10px] font-bold uppercase ${tagColor}`}>
                        {spec.tagline}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-snug text-slate-300">
                      {spec.description}
                    </p>
                    <div className="mt-2.5 flex items-center justify-between border-t border-slate-800/90 pt-2 font-mono-hud text-[10px] text-slate-400">
                      <span>ARMOR {spec.startArmor}</span>
                      <span>SCORE {spec.scoreMult.toFixed(1)}X</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Arena Map Selector (Iron Foundry / Orbital Cargo) */}
          <div className="mb-5 border border-slate-700/80 bg-slate-950/92 p-4">
            <div className="mb-2.5 flex items-center justify-between font-mono-hud text-xs font-bold tracking-widest uppercase">
              <span className="text-slate-400">SELECT ARENA MAP</span>
              <span className="text-sky-400">ACTIVE: {MAP_SPECS[hud.mapId].name}</span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {MAP_ORDER.map((mId) => {
                const mSpec = MAP_SPECS[mId];
                const active = hud.mapId === mId;
                return (
                  <button
                    key={mId}
                    type="button"
                    onClick={() => onSelectMap(mId)}
                    className={`cursor-pointer border p-3.5 text-left transition-colors ${
                      active
                        ? 'border-sky-400 bg-sky-950/40 text-white'
                        : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono-hud text-sm font-black tracking-wider uppercase">
                        {mSpec.name}
                      </span>
                      <span
                        className={`font-mono-hud text-[10px] font-bold uppercase ${
                          active ? 'text-sky-300' : 'text-slate-400'
                        }`}
                      >
                        {mSpec.tagline}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-snug text-slate-300">
                      {mSpec.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {/* MODE 1: GUN UPGRADE */}
            <div className="flex flex-col justify-between border border-amber-500/60 bg-slate-950/92 p-6">
              <div>
                <div className="mb-2 font-mono-hud text-xs font-bold tracking-[0.22em] text-amber-400 uppercase">
                  MODE 01
                </div>
                <h3 className="mb-2 text-2xl font-black tracking-wide text-white uppercase">
                  GUN UPGRADE
                </h3>
                <p className="mb-5 text-sm leading-relaxed text-slate-300">
                  Start with the Pistol and earn automatic weapon upgrades through robot kills.
                  Manual weapon switching is disabled, and dying resets you back to the Pistol.
                </p>

                <div className="mb-6 space-y-1.5 border-t border-slate-800 pt-4 font-mono-hud text-xs">
                  {GUN_UPGRADE_TIERS.map((tier) => (
                    <div key={tier.weapon} className="flex items-center justify-between">
                      <span className="text-slate-400">{tier.killsRequired} KILLS</span>
                      <span className="font-bold text-slate-100">
                        {WEAPON_SPECS[tier.weapon].shortName}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onSelectMode('gun_upgrade')}
                className="w-full cursor-pointer bg-amber-500 py-3.5 text-sm font-black tracking-[0.2em] text-slate-950 uppercase transition-colors hover:bg-amber-400"
              >
                PLAY GUN UPGRADE
              </button>
            </div>

            {/* MODE 2: FREE LOADOUT */}
            <div className="flex flex-col justify-between border border-sky-500/60 bg-slate-950/92 p-6">
              <div>
                <div className="mb-2 font-mono-hud text-xs font-bold tracking-[0.22em] text-sky-400 uppercase">
                  MODE 02
                </div>
                <h3 className="mb-2 text-2xl font-black tracking-wide text-white uppercase">
                  FREE LOADOUT
                </h3>
                <p className="mb-5 text-sm leading-relaxed text-slate-300">
                  All 5 guns are unlocked from the start. Pick any 2 guns before deploying, switch
                  freely with keys 1 and 2, and change your loadout anytime.
                </p>

                <div className="mb-6 space-y-2 border-t border-slate-800 pt-4 font-mono-hud text-xs text-slate-300">
                  <div className="flex justify-between">
                    <span className="text-slate-400">ARSENAL ACCESS</span>
                    <span className="font-bold text-sky-400">ALL 5 GUNS UNLOCKED</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">EQUIPPED SLOTS</span>
                    <span className="font-bold text-white">ANY 2 GUNS (KEYS 1 &amp; 2)</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">KILL PROGRESSION</span>
                    <span className="font-bold text-slate-300">NO AUTO-SWAP</span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onSelectMode('free_loadout')}
                className="w-full cursor-pointer bg-sky-500 py-3.5 text-sm font-black tracking-[0.2em] text-slate-950 uppercase transition-colors hover:bg-sky-400"
              >
                CHOOSE 2 GUNS
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (hud.phase === 'loadout_select') {
    return (
      <LoadoutSelectScreen
        initialLoadout={hud.loadout}
        canResumeMatch={hud.canResumeMatch}
        onConfirm={onConfirmLoadout}
        onBack={() => (hud.canResumeMatch ? onResume() : onOpenModeSelect())}
      />
    );
  }

  if (hud.phase === 'paused') {
    const isHost = lobby?.hostId === localPlayerId;
    return (
      <div className="fixed inset-0 flex overflow-y-auto bg-slate-950/78 p-4">
        <div className="mx-auto my-auto w-full max-w-md border border-slate-700 bg-slate-950 p-5 sm:p-6">
          <div className="mb-1 font-mono-hud text-xs font-bold tracking-[0.22em] text-amber-400 uppercase">
            {hud.isMultiplayer
              ? `ROOM ${hud.roomCode ?? ''} // ${hud.matchType === 'deathmatch' ? 'DEATHMATCH' : 'CO-OP'}`
              : `${DIFFICULTY_SPECS[hud.difficulty].label} // ${
                  hud.mode === 'gun_upgrade' ? 'GUN UPGRADE' : 'FREE LOADOUT'
                } // PAUSED`}
          </div>
          <h2 className="mb-5 text-2xl font-black tracking-wider text-white uppercase">
            {hud.matchType === 'deathmatch'
              ? `KILLS ${hud.kills}/${DEATHMATCH_WIN_KILLS} · SCORE ${hud.score.toLocaleString()}`
              : `WAVE ${hud.wave} · SCORE ${hud.score.toLocaleString()}`}
          </h2>

          <div className="mb-5">
            <SettingsBlock settings={settings} onChange={onUpdateSettings} />
          </div>

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onResume}
              className="w-full cursor-pointer bg-amber-500 py-3 text-sm font-black tracking-[0.2em] text-slate-950 uppercase hover:bg-amber-400"
            >
              RESUME COMBAT
            </button>
            {hud.mode === 'free_loadout' && (
              <button
                type="button"
                onClick={onOpenLoadoutFromPause}
                className="w-full cursor-pointer border border-sky-500/70 bg-sky-950/50 py-2.5 text-xs font-bold tracking-[0.18em] text-sky-300 uppercase hover:bg-sky-900/60"
              >
                CHANGE GUNS (LOADOUT)
              </button>
            )}
            {hud.isMultiplayer ? (
              <>
                {isHost && (
                  <button
                    type="button"
                    onClick={onReturnMpToLobby}
                    className="w-full cursor-pointer border border-slate-700 bg-slate-900 py-2.5 text-xs font-bold tracking-[0.18em] text-slate-200 uppercase hover:border-slate-500"
                  >
                    RETURN ROOM TO LOBBY
                  </button>
                )}
                <button
                  type="button"
                  onClick={onLeaveMpRoom}
                  className="w-full cursor-pointer border border-rose-500/60 bg-transparent py-2.5 text-xs font-bold tracking-[0.18em] text-rose-300 uppercase hover:bg-rose-950/40"
                >
                  LEAVE ROOM
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onRestartRun}
                  className="w-full cursor-pointer border border-slate-700 bg-slate-900 py-2.5 text-xs font-bold tracking-[0.18em] text-slate-200 uppercase hover:border-slate-500"
                >
                  RESTART RUN
                </button>
                <button
                  type="button"
                  onClick={onOpenModeSelect}
                  className="w-full cursor-pointer border border-slate-800 bg-transparent py-2.5 text-xs font-bold tracking-[0.18em] text-slate-400 uppercase hover:text-white"
                >
                  CHANGE MODE
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Game Over screen (Multiplayer vs Single Player)
  if (hud.isMultiplayer) {
    const isHost = lobby?.hostId === localPlayerId;
    const winner = hud.matchWinner;
    const sorted = [...(winner?.scoreboard ?? hud.scoreboard)].sort(
      (a, b) => b.kills - a.kills || b.score - a.score
    );
    const isVictory = winner?.reason === 'victory';

    return (
      <div className="fixed inset-0 flex overflow-y-auto bg-slate-950/84 p-4">
        <div className="mx-auto my-auto w-full max-w-2xl border border-slate-700 bg-slate-950 p-5 sm:p-7">
          <div
            className={`mb-1 font-mono-hud text-xs font-bold tracking-[0.25em] uppercase ${
              isVictory ? 'text-amber-400' : 'text-rose-400'
            }`}
          >
            ROOM {hud.roomCode ?? ''} ·{' '}
            {hud.matchType === 'deathmatch' ? 'DEATHMATCH COMPLETE' : `CO-OP WAVE ${hud.wave}`}
          </div>
          <h2 className="mb-5 text-3xl font-black tracking-wider text-white uppercase">
            {isVictory && winner?.winnerName
              ? `${winner.winnerName} WINS THE MATCH`
              : 'SQUAD ELIMINATED'}
          </h2>

          <div className="mb-6 border border-slate-800 bg-slate-900/70 p-4">
            <table className="w-full text-left font-mono-hud text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[10px] tracking-widest text-slate-400 uppercase">
                  <th className="py-2 pr-3">#</th>
                  <th className="py-2 pr-3">OPERATOR</th>
                  <th className="py-2 pr-3 text-right">KILLS</th>
                  <th className="py-2 pr-3 text-right">DEATHS</th>
                  <th className="py-2 pr-3 text-right">HS</th>
                  <th className="py-2 text-right">SCORE</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((p, i) => (
                  <tr key={p.id} className="border-b border-slate-800/60 text-slate-200">
                    <td className="py-2 pr-3 text-slate-400">{i + 1}</td>
                    <td className="py-2 pr-3 font-bold text-white">{p.name}</td>
                    <td className="py-2 pr-3 text-right font-bold text-amber-300">{p.kills}</td>
                    <td className="py-2 pr-3 text-right text-slate-400">{p.deaths}</td>
                    <td className="py-2 pr-3 text-right text-sky-400">{p.headshots}</td>
                    <td className="py-2 text-right font-bold text-white">
                      {p.score.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap gap-3">
            {isHost ? (
              <button
                type="button"
                onClick={onReturnMpToLobby}
                className="flex-1 cursor-pointer bg-amber-500 py-3.5 text-sm font-black tracking-[0.2em] text-slate-950 uppercase hover:bg-amber-400"
              >
                RETURN TO LOBBY
              </button>
            ) : (
              <div className="flex flex-1 items-center justify-center border border-slate-700 bg-slate-900 py-3 font-mono-hud text-xs font-bold tracking-wider text-amber-300 uppercase">
                WAITING FOR HOST TO RETURN TO LOBBY
              </div>
            )}
            <button
              type="button"
              onClick={onLeaveMpRoom}
              className="cursor-pointer border border-slate-700 bg-slate-900 px-6 py-3.5 text-xs font-bold tracking-[0.18em] text-slate-300 uppercase hover:text-white"
            >
              LEAVE ROOM
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 flex overflow-y-auto bg-slate-950/82 p-4">
      <div className="mx-auto my-auto w-full max-w-md border border-rose-500/60 bg-slate-950 p-5 sm:p-7">
        <div className="mb-1 font-mono-hud text-xs font-bold tracking-[0.25em] text-rose-400 uppercase">
          {DIFFICULTY_SPECS[hud.difficulty].label} · UNIT OFFLINE ·{' '}
          {hud.mode === 'gun_upgrade' ? 'RESET TO PISTOL' : 'FREE LOADOUT'}
        </div>
        <h2 className="mb-5 text-3xl font-black tracking-wider text-white uppercase">
          MISSION FAILED
        </h2>

        <div className="mb-6 grid grid-cols-2 gap-3">
          <div className="bg-slate-900 p-3">
            <div className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
              FINAL SCORE
            </div>
            <div className="font-mono-hud text-2xl font-bold text-amber-400">
              {hud.score.toLocaleString()}
            </div>
          </div>
          <div className="bg-slate-900 p-3">
            <div className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
              WAVE REACHED
            </div>
            <div className="font-mono-hud text-2xl font-bold text-white">{hud.wave}</div>
          </div>
          <div className="bg-slate-900 p-3">
            <div className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
              BOTS DESTROYED
            </div>
            <div className="font-mono-hud text-xl font-bold text-slate-100">{hud.kills}</div>
          </div>
          <div className="bg-slate-900 p-3">
            <div className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
              HEADSHOTS (2X)
            </div>
            <div className="font-mono-hud text-xl font-bold text-sky-400">{hud.headshots}</div>
          </div>
        </div>

        <div className="mb-5 flex items-center justify-between border-t border-slate-800 pt-3 font-mono-hud text-xs text-slate-400">
          <span>HIGH SCORE</span>
          <span className="font-bold text-amber-400">{hud.highScore.toLocaleString()}</span>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onRestartRun}
            className="w-full cursor-pointer bg-amber-500 py-3.5 text-sm font-black tracking-[0.2em] text-slate-950 uppercase hover:bg-amber-400"
          >
            DEPLOY AGAIN
          </button>
          {hud.mode === 'free_loadout' && (
            <button
              type="button"
              onClick={onOpenLoadoutFromGameOver}
              className="w-full cursor-pointer border border-sky-500/70 bg-sky-950/50 py-2.5 text-xs font-bold tracking-[0.18em] text-sky-300 uppercase hover:bg-sky-900/60"
            >
              CHANGE GUNS (LOADOUT)
            </button>
          )}
          <button
            type="button"
            onClick={onOpenModeSelect}
            className="w-full cursor-pointer border border-slate-700 bg-slate-900 py-2.5 text-xs font-bold tracking-[0.18em] text-slate-300 uppercase hover:text-white"
          >
            MODE SELECT
          </button>
        </div>
      </div>
    </div>
  );
}
