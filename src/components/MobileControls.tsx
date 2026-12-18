import { useEffect, useRef, useState } from 'react';
import { HudSnapshot, WeaponId, WEAPON_SPECS } from '../game/types';

export interface MobileControlsCallbacks {
  onMove: (right: number, forward: number, sprint: boolean) => void;
  onLook: (dx: number, dy: number) => void;
  onFire: (held: boolean) => void;
  onToggleAds: () => void;
  onJump: () => void;
  onToggleCrouch: () => void;
  onToggleLean: (dir: -1 | 1) => void;
  onReload: () => void;
  onGrenade: () => void;
  onRevive: (held: boolean) => void;
  onSwitchWeapon: (id: WeaponId) => void;
}

interface MobileControlsProps {
  hud: HudSnapshot;
  callbacks: MobileControlsCallbacks;
}

const JOY_RADIUS = 46;

export function MobileControls({ hud, callbacks }: MobileControlsProps) {
  const joyPointerId = useRef<number | null>(null);
  const joyOrigin = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lookPointerId = useRef<number | null>(null);
  const lookLast = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const primaryFirePointerId = useRef<number | null>(null);
  const primaryFireLast = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const leftFirePointerId = useRef<number | null>(null);
  const revivePointerId = useRef<number | null>(null);

  const [joyVisual, setJoyVisual] = useState<{
    active: boolean;
    baseX: number;
    baseY: number;
    dx: number;
    dy: number;
    sprinting: boolean;
  }>({
    active: false,
    baseX: 0,
    baseY: 0,
    dx: 0,
    dy: 0,
    sprinting: false,
  });

  const [firingVisual, setFiringVisual] = useState(false);

  useEffect(() => {
    return () => {
      callbacks.onMove(0, 0, false);
      callbacks.onFire(false);
      callbacks.onRevive(false);
    };
  }, [callbacks]);

  // Left-side Virtual Analog Joystick
  const handleJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== null) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    joyPointerId.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    const ox = e.clientX - rect.left;
    const oy = e.clientY - rect.top;
    joyOrigin.current = { x: e.clientX, y: e.clientY };
    setJoyVisual({
      active: true,
      baseX: ox,
      baseY: oy,
      dx: 0,
      dy: 0,
      sprinting: false,
    });
    callbacks.onMove(0, 0, false);
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    let dx = e.clientX - joyOrigin.current.x;
    let dy = e.clientY - joyOrigin.current.y;
    const dist = Math.hypot(dx, dy);
    if (dist > JOY_RADIUS) {
      const scale = JOY_RADIUS / dist;
      dx *= scale;
      dy *= scale;
    }
    const normX = Math.abs(dx) < 5 ? 0 : dx / JOY_RADIUS;
    const normY = Math.abs(dy) < 5 ? 0 : -dy / JOY_RADIUS;
    const sprinting = normY > 0.86 && Math.abs(normX) < 0.65;
    setJoyVisual((prev) => ({
      ...prev,
      dx,
      dy,
      sprinting,
    }));
    callbacks.onMove(normX, normY, sprinting);
  };

  const handleJoyUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    joyPointerId.current = null;
    setJoyVisual({
      active: false,
      baseX: 0,
      baseY: 0,
      dx: 0,
      dy: 0,
      sprinting: false,
    });
    callbacks.onMove(0, 0, false);
  };

  // Right-half Open Camera Look Pad
  const handleLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== null) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    lookPointerId.current = e.pointerId;
    lookLast.current = { x: e.clientX, y: e.clientY };
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    const dx = e.clientX - lookLast.current.x;
    const dy = e.clientY - lookLast.current.y;
    lookLast.current = { x: e.clientX, y: e.clientY };
    callbacks.onLook(dx, dy);
  };

  const handleLookUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    lookPointerId.current = null;
  };

  // Primary Right-Thumb Fire Button (Hold to Shoot + Drag to Track)
  const handlePrimaryFireDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    primaryFirePointerId.current = e.pointerId;
    primaryFireLast.current = { x: e.clientX, y: e.clientY };
    setFiringVisual(true);
    callbacks.onFire(true);
  };

  const handlePrimaryFireMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (primaryFirePointerId.current !== e.pointerId) return;
    e.stopPropagation();
    const dx = e.clientX - primaryFireLast.current.x;
    const dy = e.clientY - primaryFireLast.current.y;
    primaryFireLast.current = { x: e.clientX, y: e.clientY };
    if (Math.abs(dx) > 0.2 || Math.abs(dy) > 0.2) {
      callbacks.onLook(dx, dy);
    }
  };

  const handlePrimaryFireUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (primaryFirePointerId.current !== e.pointerId) return;
    e.stopPropagation();
    primaryFirePointerId.current = null;
    if (leftFirePointerId.current === null) {
      setFiringVisual(false);
      callbacks.onFire(false);
    }
  };

  // Secondary Left-Thumb Fire Button (for ADS + Look with Right Thumb)
  const handleLeftFireDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    leftFirePointerId.current = e.pointerId;
    setFiringVisual(true);
    callbacks.onFire(true);
  };

  const handleLeftFireUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (leftFirePointerId.current !== e.pointerId) return;
    e.stopPropagation();
    leftFirePointerId.current = null;
    if (primaryFirePointerId.current === null) {
      setFiringVisual(false);
      callbacks.onFire(false);
    }
  };

  // Hold-to-Revive (Co-op)
  const handleReviveDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    revivePointerId.current = e.pointerId;
    callbacks.onRevive(true);
  };

  const handleReviveUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (revivePointerId.current !== e.pointerId) return;
    e.stopPropagation();
    revivePointerId.current = null;
    callbacks.onRevive(false);
  };

  const grenadeReady = hud.grenades > 0 && hud.grenadeCooldown <= 0.02;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none">
      {/* Left Movement Joystick Zone */}
      <div
        onPointerDown={handleJoyDown}
        onPointerMove={handleJoyMove}
        onPointerUp={handleJoyUp}
        onPointerCancel={handleJoyUp}
        className="touch-zone pointer-events-auto absolute top-[24%] bottom-0 left-0 w-[40%]"
      >
        {/* Static Idle Ring Guide */}
        {!joyVisual.active && (
          <div className="pointer-events-none absolute bottom-16 left-5 flex h-24 w-24 items-center justify-center rounded-full border border-slate-400/35 bg-slate-950/35 sm:bottom-18 sm:left-8">
            <div className="h-10 w-10 rounded-full border border-amber-400/60 bg-amber-400/20" />
            <span className="absolute -top-4 font-mono-hud text-[9px] font-bold tracking-widest text-slate-300/70 uppercase">
              MOVE / SPRINT
            </span>
          </div>
        )}

        {/* Active Dynamic Joystick */}
        {joyVisual.active && (
          <div
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${joyVisual.baseX}px`, top: `${joyVisual.baseY}px` }}
          >
            {joyVisual.sprinting && (
              <div className="mb-1.5 text-center font-mono-hud text-[10px] font-black tracking-widest text-amber-300 uppercase">
                ▲ SPRINT
              </div>
            )}
            <div
              className={`relative flex h-26 w-26 items-center justify-center rounded-full border-2 ${
                joyVisual.sprinting
                  ? 'border-amber-400/80 bg-amber-950/30'
                  : 'border-slate-300/45 bg-slate-950/45'
              }`}
            >
              <div
                className={`h-11 w-11 rounded-full border-2 ${
                  joyVisual.sprinting
                    ? 'border-amber-300 bg-amber-400/75'
                    : 'border-white/80 bg-slate-200/45'
                }`}
                style={{
                  transform: `translate(${joyVisual.dx}px, ${joyVisual.dy}px)`,
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Right Camera Look Pad */}
      <div
        onPointerDown={handleLookDown}
        onPointerMove={handleLookMove}
        onPointerUp={handleLookUp}
        onPointerCancel={handleLookUp}
        className="touch-zone pointer-events-auto absolute top-[56px] right-0 bottom-0 left-[40%]"
      />

      {/* Secondary Left Fire Button (above joystick for ADS sniping) */}
      <button
        type="button"
        onPointerDown={handleLeftFireDown}
        onPointerUp={handleLeftFireUp}
        onPointerCancel={handleLeftFireUp}
        aria-label="Left Fire"
        className={`touch-zone pointer-events-auto absolute bottom-42 left-4 flex h-12 w-12 items-center justify-center rounded-full border-2 transition-colors sm:bottom-46 sm:left-7 ${
          firingVisual
            ? 'border-amber-300 bg-amber-500/85 text-slate-950'
            : 'border-amber-400/70 bg-slate-950/65 text-amber-300'
        }`}
      >
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="7" />
          <circle cx="12" cy="12" r="2" fill="currentColor" />
          <line x1="12" y1="2" x2="12" y2="6" />
          <line x1="12" y1="18" x2="12" y2="22" />
          <line x1="2" y1="12" x2="6" y2="12" />
          <line x1="18" y1="12" x2="22" y2="12" />
        </svg>
      </button>

      {/* Peek Left / Right Toggles (Right-side upper-mid utility pair) */}
      <div className="pointer-events-auto absolute right-3 bottom-48 flex items-center gap-2 sm:right-6 sm:bottom-52">
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            callbacks.onToggleLean(-1);
          }}
          aria-label="Peek Left"
          className={`touch-zone flex h-11 min-w-[44px] items-center justify-center border px-2.5 font-mono-hud text-xs font-black uppercase ${
            hud.lean < -0.15
              ? 'border-sky-300 bg-sky-500/85 text-slate-950'
              : 'border-slate-500/60 bg-slate-950/65 text-slate-200'
          }`}
        >
          &lt; Q
        </button>
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            callbacks.onToggleLean(1);
          }}
          aria-label="Peek Right"
          className={`touch-zone flex h-11 min-w-[44px] items-center justify-center border px-2.5 font-mono-hud text-xs font-black uppercase ${
            hud.lean > 0.15
              ? 'border-sky-300 bg-sky-500/85 text-slate-950'
              : 'border-slate-500/60 bg-slate-950/65 text-slate-200'
          }`}
        >
          E &gt;
        </button>
      </div>

      {/* Right Thumb Tactical Action Cluster */}
      <div className="pointer-events-none absolute right-3 bottom-14 flex items-end gap-2 sm:right-6 sm:bottom-16 sm:gap-2.5">
        {/* Inner Column: Grenade + Crouch */}
        <div className="pointer-events-auto flex flex-col items-center gap-2.5">
          <button
            type="button"
            disabled={!grenadeReady}
            onPointerDown={(e) => {
              e.stopPropagation();
              callbacks.onGrenade();
            }}
            aria-label="Throw Frag Grenade"
            className={`touch-zone flex h-11 w-11 flex-col items-center justify-center rounded-full border font-mono-hud text-[9px] font-black uppercase ${
              grenadeReady
                ? 'border-emerald-400/80 bg-slate-950/75 text-emerald-300 active:bg-emerald-500 active:text-slate-950'
                : 'border-slate-700/60 bg-slate-950/50 text-slate-500'
            }`}
          >
            <span>FRAG</span>
            <span className="text-[11px] leading-none">{hud.grenades}</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              callbacks.onToggleCrouch();
            }}
            aria-label="Toggle Crouch"
            className={`touch-zone flex h-11 w-11 items-center justify-center rounded-full border font-mono-hud text-[9px] font-black uppercase ${
              hud.crouching
                ? 'border-amber-300 bg-amber-400/85 text-slate-950'
                : 'border-slate-400/60 bg-slate-950/65 text-slate-200'
            }`}
          >
            CRCH
          </button>
        </div>

        {/* Middle Column: ADS Scope + Reload */}
        <div className="pointer-events-auto flex flex-col items-center gap-2.5">
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              callbacks.onToggleAds();
            }}
            aria-label="Aim Down Sights"
            className={`touch-zone flex h-12 w-12 items-center justify-center rounded-full border-2 font-mono-hud text-[10px] font-black uppercase ${
              hud.isAiming
                ? 'border-sky-300 bg-sky-500/85 text-slate-950'
                : 'border-sky-400/70 bg-slate-950/70 text-sky-300'
            }`}
          >
            AIM
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              callbacks.onReload();
            }}
            aria-label="Reload Weapon"
            className={`touch-zone flex h-11 w-11 items-center justify-center rounded-full border font-mono-hud text-[9px] font-black uppercase ${
              hud.isReloading
                ? 'border-amber-400 bg-amber-950/80 text-amber-300'
                : 'border-slate-400/65 bg-slate-950/65 text-slate-100 active:border-amber-400'
            }`}
          >
            {hud.isReloading ? `${Math.round(hud.reloadProgress * 100)}%` : 'RLD'}
          </button>
        </div>

        {/* Outer Column: Jump + Large Primary Fire (with drag-to-aim) */}
        <div className="pointer-events-auto flex flex-col items-center gap-2.5">
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              callbacks.onJump();
            }}
            aria-label="Jump"
            className="touch-zone flex h-12 w-12 items-center justify-center rounded-full border border-slate-300/65 bg-slate-950/65 font-mono-hud text-[10px] font-black text-white uppercase active:bg-slate-200 active:text-slate-950"
          >
            JUMP
          </button>

          <button
            type="button"
            onPointerDown={handlePrimaryFireDown}
            onPointerMove={handlePrimaryFireMove}
            onPointerUp={handlePrimaryFireUp}
            onPointerCancel={handlePrimaryFireUp}
            aria-label="Fire Weapon"
            className={`touch-zone flex h-[74px] w-[74px] flex-col items-center justify-center rounded-full border-3 font-mono-hud transition-colors ${
              firingVisual
                ? 'border-amber-200 bg-amber-500/90 text-slate-950'
                : 'border-amber-400/85 bg-amber-500/25 text-amber-200'
            }`}
          >
            <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2.2">
              <circle cx="12" cy="12" r="7.5" />
              <circle cx="12" cy="12" r="2.2" fill="currentColor" />
              <line x1="12" y1="2" x2="12" y2="6" />
              <line x1="12" y1="18" x2="12" y2="22" />
              <line x1="2" y1="12" x2="6" y2="12" />
              <line x1="18" y1="12" x2="22" y2="12" />
            </svg>
            <span className="mt-0.5 text-[9px] font-black tracking-widest uppercase">FIRE</span>
          </button>
        </div>
      </div>

      {/* Contextual Hold-To-Revive Button (Co-op Multiplayer) */}
      {hud.reviveTargetName && (
        <div className="pointer-events-auto absolute bottom-28 left-1/2 -translate-x-1/2">
          <button
            type="button"
            onPointerDown={handleReviveDown}
            onPointerUp={handleReviveUp}
            onPointerCancel={handleReviveUp}
            className="touch-zone min-h-[44px] border-2 border-emerald-400 bg-emerald-950/92 px-5 py-2 font-mono-hud text-xs font-black tracking-widest text-emerald-200 uppercase active:bg-emerald-500 active:text-slate-950"
          >
            <div>HOLD TO REVIVE {hud.reviveTargetName}</div>
            {hud.reviveProgress > 0 && (
              <div className="mt-1.5 h-1.5 w-full overflow-hidden bg-slate-800">
                <div
                  className="h-full bg-emerald-400"
                  style={{ width: `${Math.round(hud.reviveProgress * 100)}%` }}
                />
              </div>
            )}
          </button>
        </div>
      )}

      {/* Free Loadout Slot Switcher (Top-Left below score on portrait, Bottom-Center on wider screens) */}
      {hud.mode === 'free_loadout' && (
        <div className="pointer-events-auto absolute top-[54px] left-2 flex items-center gap-1.5 sm:top-auto sm:bottom-2 sm:left-1/2 sm:-translate-x-1/2">
          {hud.weapons.map((w) => {
            const active = w.id === hud.activeWeapon;
            return (
              <button
                key={`${w.slot}-${w.id}`}
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  callbacks.onSwitchWeapon(w.id);
                }}
                className={`touch-zone min-h-[40px] border px-3 py-1.5 font-mono-hud text-[11px] font-black tracking-wider uppercase ${
                  active
                    ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                    : 'border-slate-700 bg-slate-950/80 text-slate-300'
                }`}
              >
                {w.slot}. {WEAPON_SPECS[w.id].shortName}
              </button>
            );
          })}
        </div>
      )}

      {/* Auto-Fire Active Badge */}
      {hud.autoFire && (
        <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 border border-emerald-400/50 bg-slate-950/75 px-2.5 py-0.5 font-mono-hud text-[9px] font-bold tracking-widest text-emerald-300 uppercase">
          AUTO-FIRE ARMED
        </div>
      )}
    </div>
  );
}
