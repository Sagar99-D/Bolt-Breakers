import { useEffect, useMemo, useRef, useState } from 'react';
import { HUD } from './components/HUD';
import { Menus } from './components/Menus';
import { MobileControlsCallbacks } from './components/MobileControls';
import { GameEngine } from './game/engine';
import { resolveInitialRoomCode, ServerProbeResult } from './game/netClient';
import {
  GameSettings,
  GRENADE_SPEC,
  HudSnapshot,
  LobbyRoomState,
  WEAPON_ORDER,
  WEAPON_SPECS,
} from './game/types';

const SETTINGS_STORAGE_KEY = 'iron_sector_settings_v1';

function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GameSettings>;
      return {
        sensitivity: typeof parsed.sensitivity === 'number' ? parsed.sensitivity : 1.0,
        volume: typeof parsed.volume === 'number' ? parsed.volume : 0.7,
        mobileControls:
          parsed.mobileControls === 'on' || parsed.mobileControls === 'off'
            ? parsed.mobileControls
            : 'auto',
        mobileAutoFire: Boolean(parsed.mobileAutoFire),
      };
    }
  } catch {
    // ignore
  }
  return { sensitivity: 1.0, volume: 0.7, mobileControls: 'auto', mobileAutoFire: false };
}

const INITIAL_HUD: HudSnapshot = {
  phase: 'menu',
  isMultiplayer: false,
  roomCode: null,
  matchType: 'coop',
  mode: 'gun_upgrade',
  mapId: 'foundry',
  difficulty: 'normal',
  loadout: ['rifle', 'shotgun'],
  canResumeMatch: false,
  crouching: false,
  lean: 0,
  health: 100,
  maxHealth: 100,
  armor: 50,
  maxArmor: 100,
  alive: true,
  downed: false,
  respawnTimer: 0,
  reviveTargetName: null,
  reviveProgress: 0,
  score: 0,
  highScore: 0,
  kills: 0,
  deaths: 0,
  headshots: 0,
  wave: 1,
  enemiesRemaining: 0,
  waveBanner: null,
  unlockBanner: null,
  pickupNotice: null,
  activeWeapon: 'pistol',
  weapons: WEAPON_ORDER.map((id) => ({
    id,
    slot: WEAPON_SPECS[id].slot,
    shortName: WEAPON_SPECS[id].shortName,
    name: WEAPON_SPECS[id].name,
    unlocked: id === 'pistol',
    mag: WEAPON_SPECS[id].magSize,
    magSize: WEAPON_SPECS[id].magSize,
    reserve: WEAPON_SPECS[id].startReserve,
  })),
  upgradeProgress: {
    currentWeapon: 'pistol',
    nextWeapon: 'shotgun',
    kills: 0,
    prevThreshold: 0,
    nextThreshold: 5,
  },
  isReloading: false,
  reloadProgress: 0,
  isAiming: false,
  isSniperScoped: false,
  crosshairSpreadPx: 10,
  hitMarker: 'none',
  damageFlash: 0,
  pointerLocked: false,
  enemyBars: [],
  remoteLabels: [],
  scoreboard: [],
  matchWinner: null,
  grenades: GRENADE_SPEC.startCount,
  maxGrenades: GRENADE_SPEC.maxCount,
  grenadeCooldown: 0,
  touchActive: false,
  autoFire: false,
  sprintLocked: false,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [showStartSettings, setShowStartSettings] = useState(false);
  const [lobby, setLobby] = useState<LobbyRoomState | null>(null);
  const [mpNotice, setMpNotice] = useState<string | null>(null);
  const [localPlayerId, setLocalPlayerId] = useState('');
  const [mpServerUrl, setMpServerUrl] = useState('');

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const engine = new GameEngine(
      el,
      settings,
      (snapshot) => {
        setHud(snapshot);
      },
      (nextLobby, notice) => {
        setLobby(nextLobby);
        setLocalPlayerId(engine.getLocalPlayerId());
        if (notice !== undefined) {
          setMpNotice(notice);
        }
      }
    );
    engineRef.current = engine;
    setMpServerUrl(engine.getMultiplayerServerUrl());
    if (resolveInitialRoomCode()) {
      engine.openMultiplayerMenu();
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // Mount WebGL scene once; settings updates flow via engineRef
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (hud.phase === 'menu' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        engineRef.current?.openModeSelect();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hud.phase]);

  const handleUpdateSettings = (next: GameSettings) => {
    setSettings(next);
    engineRef.current?.updateSettings(next);
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const mobileCallbacks = useMemo<MobileControlsCallbacks>(
    () => ({
      onMove: (right, forward, sprint) => engineRef.current?.setTouchMove(right, forward, sprint),
      onLook: (dx, dy) => engineRef.current?.addTouchLook(dx, dy),
      onFire: (held) => engineRef.current?.setTouchFire(held),
      onToggleAds: () => engineRef.current?.toggleTouchAds(),
      onJump: () => engineRef.current?.triggerTouchJump(),
      onToggleCrouch: () => engineRef.current?.toggleTouchCrouch(),
      onToggleLean: (dir) => engineRef.current?.toggleTouchLean(dir),
      onReload: () => engineRef.current?.triggerTouchReload(),
      onGrenade: () => engineRef.current?.triggerTouchGrenade(),
      onRevive: (held) => engineRef.current?.setTouchRevive(held),
      onSwitchWeapon: (id) => engineRef.current?.switchWeaponSlot(id),
    }),
    []
  );

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0b0e14]">
      {/* Isolated WebGL canvas container */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* Low-occlusion HUD + Mobile Multi-Touch Overlay */}
      <HUD
        hud={hud}
        mobileCallbacks={mobileCallbacks}
        onPause={() => engineRef.current?.pauseGame()}
      />

      {/* Start / Multiplayer / Mode Select / Loadout Select / Pause / Game Over Menus */}
      <Menus
        hud={hud}
        settings={settings}
        showStartSettings={showStartSettings}
        lobby={lobby}
        localPlayerId={localPlayerId}
        mpNotice={mpNotice}
        mpServerUrl={mpServerUrl}
        onSetMpServerUrl={(url) => {
          const res = engineRef.current?.setMultiplayerServerUrl(url) ?? {
            ok: false,
            normalized: mpServerUrl,
            error: 'Engine not ready.',
          };
          if (res.ok) setMpServerUrl(res.normalized);
          return res;
        }}
        onProbeMpServer={(overrideUrl): Promise<ServerProbeResult> =>
          engineRef.current
            ? engineRef.current.probeMultiplayerServer(overrideUrl)
            : Promise.resolve({ reachable: false, multiplayer: false, mode: 'p2p', targetUrl: '' })
        }
        onClearMpNotice={() => setMpNotice(null)}
        onToggleStartSettings={setShowStartSettings}
        onUpdateSettings={handleUpdateSettings}
        onOpenModeSelect={() => engineRef.current?.openModeSelect()}
        onOpenMultiplayer={() => {
          setMpNotice(null);
          engineRef.current?.openMultiplayerMenu();
        }}
        onCreateRoom={(name) =>
          engineRef.current
            ? engineRef.current.createMultiplayerRoom(name)
            : Promise.resolve({ ok: false, error: 'Engine not ready.' })
        }
        onJoinRoom={(code, name) =>
          engineRef.current
            ? engineRef.current.joinMultiplayerRoom(code, name)
            : Promise.resolve({ ok: false, error: 'Engine not ready.' })
        }
        onSetMpConfig={(mode, matchType, mapId) =>
          engineRef.current?.setMultiplayerConfig(mode, matchType, mapId)
        }
        onSetMpLoadout={(guns) => engineRef.current?.setMultiplayerLoadout(guns)}
        onStartMpMatch={() => engineRef.current?.startMultiplayerRoomMatch()}
        onReturnMpToLobby={() => engineRef.current?.returnMultiplayerToLobby()}
        onLeaveMpRoom={() => {
          setMpNotice(null);
          engineRef.current?.leaveMultiplayerRoom();
        }}
        onSelectMap={(mapId) => engineRef.current?.setMap(mapId)}
        onSelectDifficulty={(diff) => engineRef.current?.setDifficulty(diff)}
        onSelectMode={(mode) => engineRef.current?.selectMode(mode)}
        onConfirmLoadout={(guns) => engineRef.current?.confirmLoadout(guns)}
        onOpenLoadoutFromPause={() => engineRef.current?.openLoadoutSelect(true)}
        onOpenLoadoutFromGameOver={() => engineRef.current?.openLoadoutSelect(false)}
        onRestartRun={() => engineRef.current?.startNewGame()}
        onResume={() => engineRef.current?.resumeGame()}
        onQuitToMenu={() => engineRef.current?.quitToMenu()}
      />
    </div>
  );
}
