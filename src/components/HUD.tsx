import { useEffect, useState } from 'react';
import {
  DEATHMATCH_WIN_KILLS,
  DIFFICULTY_SPECS,
  HudSnapshot,
  MAP_SPECS,
  WEAPON_SPECS,
} from '../game/types';

interface HUDProps {
  hud: HudSnapshot;
}

export function HUD({ hud }: HUDProps) {
  const [tabHeld, setTabHeld] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Tab' && hud.phase === 'playing') {
        e.preventDefault();
        setTabHeld(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Tab') {
        setTabHeld(false);
      }
    };
    const onBlur = () => setTabHeld(false);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [hud.phase]);

  if (hud.phase !== 'playing') return null;

  const activeSpec = WEAPON_SPECS[hud.activeWeapon];
  const activeSlot = hud.weapons.find((w) => w.id === hud.activeWeapon) ?? hud.weapons[0];
  const healthPct = Math.max(0, Math.min(100, (hud.health / hud.maxHealth) * 100));
  const armorPct = Math.max(0, Math.min(100, (hud.armor / hud.maxArmor) * 100));

  const healthColor =
    healthPct > 55 ? 'bg-emerald-400' : healthPct > 25 ? 'bg-amber-400' : 'bg-rose-500';

  const upg = hud.upgradeProgress;
  const upgradePct =
    upg.nextThreshold !== null
      ? Math.max(
          0,
          Math.min(
            100,
            ((upg.kills - upg.prevThreshold) / (upg.nextThreshold - upg.prevThreshold)) * 100
          )
        )
      : 100;
  const killsNeeded =
    upg.nextThreshold !== null ? Math.max(0, upg.nextThreshold - upg.kills) : 0;

  const isDeathmatch = hud.isMultiplayer && hud.matchType === 'deathmatch';
  const sortedScoreboard = hud.isMultiplayer
    ? [...hud.scoreboard].sort((a, b) => b.kills - a.kills || b.score - a.score)
    : [];

  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden select-none">
      {/* Damage Vignette Flash */}
      {hud.damageFlash > 0.01 && (
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at center, transparent 48%, rgba(220, 38, 38, 0.72) 100%)',
            opacity: hud.damageFlash,
          }}
        />
      )}

      {/* Enemy Projected Health Bars */}
      {hud.enemyBars.map((bar) => {
        const pct = Math.max(0, Math.min(100, (bar.hp / bar.maxHp) * 100));
        const barWidth = Math.max(44, Math.min(84, 780 / Math.max(8, bar.distance)));
        const fillClass =
          bar.type === 'heavy'
            ? 'bg-amber-400'
            : bar.type === 'fast'
              ? 'bg-orange-500'
              : 'bg-rose-500';
        return (
          <div
            key={bar.id}
            className="absolute -translate-x-1/2 -translate-y-full"
            style={{ left: `${bar.x}px`, top: `${bar.y}px`, width: `${barWidth}px` }}
          >
            <div className="mb-0.5 text-center text-[9px] font-bold tracking-wider text-slate-200/85 uppercase">
              {bar.type === 'heavy' ? 'GOLIATH' : bar.type === 'fast' ? 'STALKER' : 'ENFORCER'}
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-xs border border-slate-900/90 bg-slate-950/85">
              <div className={`h-full ${fillClass}`} style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}

      {/* Remote Players Projected Overhead Labels */}
      {hud.remoteLabels.map((pl) => {
        const hpPct = Math.max(0, Math.min(100, (pl.hp / pl.maxHp) * 100));
        return (
          <div
            key={pl.id}
            className="absolute -translate-x-1/2 -translate-y-full"
            style={{ left: `${pl.x}px`, top: `${pl.y}px` }}
          >
            <div
              className={`mb-0.5 px-1.5 py-0.5 text-center font-mono-hud text-[10px] font-bold tracking-wider uppercase ${
                pl.downed
                  ? 'border border-rose-500/80 bg-rose-950/90 text-rose-200'
                  : isDeathmatch
                    ? 'bg-slate-950/80 text-rose-300'
                    : 'bg-slate-950/80 text-sky-300'
              }`}
            >
              {pl.name}
              {pl.downed ? ' · DOWNED' : ''}
            </div>
            <div className="mx-auto h-1.5 w-16 overflow-hidden border border-slate-900 bg-slate-950/90">
              <div
                className={`h-full ${
                  pl.downed ? 'bg-amber-400' : isDeathmatch ? 'bg-rose-500' : 'bg-emerald-400'
                }`}
                style={{ width: `${pl.downed ? Math.round(pl.reviveProgress * 100) : hpPct}%` }}
              />
            </div>
          </div>
        );
      })}

      {/* Sniper Zoom Scope Overlay */}
      {hud.isSniperScoped ? (
        <div className="absolute inset-0 flex items-center justify-center">
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at center, transparent 31%, rgba(6, 9, 14, 0.98) 32.5%)',
            }}
          />
          <svg
            viewBox="0 0 400 400"
            className="relative h-[68vmin] w-[68vmin]"
            aria-hidden="true"
          >
            <circle cx="200" cy="200" r="190" fill="none" stroke="#38bdf8" strokeOpacity="0.45" strokeWidth="2" />
            <circle cx="200" cy="200" r="184" fill="none" stroke="#0f172a" strokeWidth="4" />
            <line x1="12" y1="200" x2="184" y2="200" stroke="#e2e8f0" strokeWidth="1.2" />
            <line x1="216" y1="200" x2="388" y2="200" stroke="#e2e8f0" strokeWidth="1.2" />
            <line x1="200" y1="12" x2="200" y2="184" stroke="#e2e8f0" strokeWidth="1.2" />
            <line x1="200" y1="216" x2="200" y2="388" stroke="#e2e8f0" strokeWidth="1.2" />
            {[-45, -30, -15, 15, 30, 45].map((off) => (
              <g key={off}>
                <line x1={200 + off} y1="196" x2={200 + off} y2="204" stroke="#38bdf8" strokeWidth="1.2" />
                <line x1="196" y1={200 + off} x2="204" y2={200 + off} stroke="#38bdf8" strokeWidth="1.2" />
              </g>
            ))}
            <circle cx="200" cy="200" r="2.2" fill="#f43f5e" />
          </svg>
        </div>
      ) : (
        hud.alive &&
        !hud.downed &&
        !hud.isAiming && (
          /* Dynamic Hip Crosshair (hidden during ADS so aim stays on the 3D red dot) */
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="relative flex items-center justify-center">
              <div className="h-1 w-1 rounded-full bg-white/90" />
              <div
                className="absolute h-2.5 w-0.5 bg-white/90"
                style={{ transform: `translateY(${-hud.crosshairSpreadPx - 5}px)` }}
              />
              <div
                className="absolute h-2.5 w-0.5 bg-white/90"
                style={{ transform: `translateY(${hud.crosshairSpreadPx + 5}px)` }}
              />
              <div
                className="absolute h-0.5 w-2.5 bg-white/90"
                style={{ transform: `translateX(${-hud.crosshairSpreadPx - 5}px)` }}
              />
              <div
                className="absolute h-0.5 w-2.5 bg-white/90"
                style={{ transform: `translateX(${hud.crosshairSpreadPx + 5}px)` }}
              />
            </div>
          </div>
        )
      )}

      {/* Hit Marker Overlay */}
      {hud.hitMarker !== 'none' && (
        <div className="absolute inset-0 flex items-center justify-center">
          <svg viewBox="0 0 40 40" className="h-9 w-9" aria-hidden="true">
            <g
              stroke={hud.hitMarker === 'head' ? '#fbbf24' : '#f8fafc'}
              strokeWidth={hud.hitMarker === 'head' ? '3' : '2.2'}
              strokeLinecap="square"
            >
              <line x1="7" y1="7" x2="14" y2="14" />
              <line x1="33" y1="7" x2="26" y2="14" />
              <line x1="7" y1="33" x2="14" y2="26" />
              <line x1="33" y1="33" x2="26" y2="26" />
            </g>
          </svg>
        </div>
      )}

      {/* Reload Progress Bar */}
      {hud.isReloading && hud.alive && !hud.downed && (
        <div className="absolute top-[56%] left-1/2 -translate-x-1/2">
          <div className="mb-1 text-center font-mono-hud text-[11px] font-bold tracking-widest text-amber-400">
            RELOADING
          </div>
          <div className="h-1.5 w-28 overflow-hidden rounded-xs bg-slate-900/90">
            <div
              className="h-full bg-amber-400"
              style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* Co-op Teammate Revive Prompt */}
      {hud.reviveTargetName && !hud.downed && hud.alive && (
        <div className="absolute top-[62%] left-1/2 -translate-x-1/2 border border-emerald-400/80 bg-slate-950/92 px-5 py-2.5 text-center">
          <div className="font-mono-hud text-xs font-bold tracking-widest text-emerald-300 uppercase">
            HOLD [E] TO REVIVE {hud.reviveTargetName}
          </div>
          {hud.reviveProgress > 0 && (
            <div className="mt-1.5 h-1.5 w-44 overflow-hidden bg-slate-800">
              <div
                className="h-full bg-emerald-400"
                style={{ width: `${Math.round(hud.reviveProgress * 100)}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* Local Downed / Deathmatch Respawn Status */}
      {hud.downed && (
        <div className="absolute inset-0 flex items-center justify-center bg-rose-950/35">
          <div className="border border-rose-500 bg-slate-950/95 px-7 py-5 text-center">
            <div className="font-mono-hud text-xs font-bold tracking-[0.22em] text-rose-400 uppercase">
              OPERATOR DOWNED
            </div>
            <div className="mt-1 text-xl font-black tracking-wider text-white uppercase">
              AWAITING TEAMMATE REVIVE
            </div>
            <div className="mx-auto mt-3 h-2 w-56 overflow-hidden bg-slate-800">
              <div
                className="h-full bg-emerald-400"
                style={{ width: `${Math.round(hud.reviveProgress * 100)}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {!hud.alive && hud.isMultiplayer && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/45">
          <div className="border border-rose-500 bg-slate-950/95 px-8 py-5 text-center">
            <div className="font-mono-hud text-xs font-bold tracking-[0.22em] text-rose-400 uppercase">
              ELIMINATED
            </div>
            <div className="mt-1 font-mono-hud text-2xl font-black tracking-wider text-white uppercase">
              RESPAWNING IN {Math.max(0.1, hud.respawnTimer).toFixed(1)}S
            </div>
          </div>
        </div>
      )}

      {/* Top-Left: Wave/Target, Hostiles/Deaths, Kills, Score */}
      <div className="absolute top-4 left-4 flex items-stretch gap-2.5">
        {isDeathmatch ? (
          <>
            <div className="border-l-3 border-rose-500 bg-slate-950/80 px-3.5 py-2">
              <div className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                DEATHMATCH
              </div>
              <div className="font-mono-hud text-2xl leading-none font-bold text-white">
                {hud.kills} <span className="text-sm text-slate-400">/ {DEATHMATCH_WIN_KILLS}</span>
              </div>
            </div>
            <div className="bg-slate-950/80 px-3.5 py-2">
              <div className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                DEATHS
              </div>
              <div className="font-mono-hud text-2xl leading-none font-bold text-rose-400">
                {hud.deaths}
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="border-l-3 border-amber-400 bg-slate-950/80 px-3.5 py-2">
              <div className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                WAVE
              </div>
              <div className="font-mono-hud text-2xl leading-none font-bold text-white">
                {hud.wave}
              </div>
            </div>
            <div className="bg-slate-950/80 px-3.5 py-2">
              <div className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                HOSTILES
              </div>
              <div className="font-mono-hud text-2xl leading-none font-bold text-rose-400">
                {hud.enemiesRemaining}
              </div>
            </div>
            <div className="bg-slate-950/80 px-3.5 py-2">
              <div className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                KILLS
              </div>
              <div className="font-mono-hud text-2xl leading-none font-bold text-sky-400">
                {hud.kills}
              </div>
            </div>
          </>
        )}
        <div className="bg-slate-950/80 px-3.5 py-2">
          <div className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">SCORE</div>
          <div className="font-mono-hud text-2xl leading-none font-bold text-amber-400">
            {hud.score.toLocaleString()}
          </div>
        </div>
      </div>

      {/* Top-Right: Room Code / Difficulty, Mode Tag & Hints */}
      <div className="absolute top-4 right-4 flex items-center gap-2">
        {hud.isMultiplayer && hud.roomCode ? (
          <div className="border border-sky-500/60 bg-slate-950/85 px-3 py-1.5 font-mono-hud text-[11px] font-bold tracking-widest text-sky-300 uppercase">
            ROOM {hud.roomCode}
          </div>
        ) : (
          <div
            className={`border bg-slate-950/85 px-3 py-1.5 font-mono-hud text-[11px] font-bold tracking-widest uppercase ${
              hud.difficulty === 'easy'
                ? 'border-emerald-500/70 text-emerald-300'
                : hud.difficulty === 'hard'
                  ? 'border-rose-500/70 text-rose-300'
                  : 'border-amber-500/60 text-amber-300'
            }`}
          >
            {DIFFICULTY_SPECS[hud.difficulty].label}
          </div>
        )}
        <div className="bg-slate-950/80 px-3 py-1.5 font-mono-hud text-[11px] font-bold tracking-wider text-slate-300 uppercase">
          {MAP_SPECS[hud.mapId].name}
        </div>
        <div className="bg-slate-950/80 px-3 py-1.5 font-mono-hud text-[11px] font-bold tracking-wider text-amber-300 uppercase">
          {hud.mode === 'gun_upgrade' ? 'GUN UPGRADE' : 'FREE LOADOUT'}
        </div>
        <div className="bg-slate-950/75 px-3 py-1.5 text-[11px] font-semibold tracking-wider text-slate-300 uppercase">
          TAB SCORE · ESC PAUSE
        </div>
      </div>

      {/* Center-Top Banners */}
      <div className="absolute top-16 left-1/2 flex -translate-x-1/2 flex-col items-center gap-2">
        {hud.waveBanner && (
          <div className="border-y border-amber-400/70 bg-slate-950/90 px-6 py-2 text-center font-mono-hud text-lg font-bold tracking-[0.2em] text-amber-300 uppercase">
            {hud.waveBanner}
          </div>
        )}
        {hud.unlockBanner && (
          <div className="border border-amber-400 bg-slate-950/95 px-6 py-2 text-center font-mono-hud text-base font-black tracking-[0.22em] text-amber-300 uppercase">
            {hud.unlockBanner}
          </div>
        )}
        {hud.pickupNotice && (
          <div className="bg-slate-950/85 px-3.5 py-1 font-mono-hud text-xs font-bold tracking-widest text-emerald-300 uppercase">
            {hud.pickupNotice}
          </div>
        )}
      </div>

      {/* Click to Lock Pointer prompt if unlocked during playing */}
      {!hud.pointerLocked && !tabHeld && (
        <div className="absolute top-1/3 left-1/2 -translate-x-1/2 border border-amber-400/70 bg-slate-950/92 px-5 py-2.5 text-center">
          <div className="text-xs font-bold tracking-widest text-amber-300 uppercase">
            CLICK ANYWHERE TO ENGAGE MOUSE LOOK
          </div>
        </div>
      )}

      {/* Hold Tab Scoreboard Overlay */}
      {tabHeld && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/55 p-6">
          <div className="w-full max-w-3xl border border-slate-700 bg-slate-950/95 p-5">
            <div className="mb-4 flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <div className="font-mono-hud text-[11px] font-bold tracking-[0.22em] text-amber-400 uppercase">
                  {hud.isMultiplayer
                    ? `${isDeathmatch ? 'DEATHMATCH (FIRST TO 40)' : `CO-OP WAVE ${hud.wave}`} // ROOM ${hud.roomCode ?? ''}`
                    : `SOLO COMBAT // WAVE ${hud.wave}`}
                </div>
                <h3 className="mt-0.5 text-xl font-black tracking-wider text-white uppercase">
                  LIVE SCOREBOARD
                </h3>
              </div>
              <div className="font-mono-hud text-xs font-bold text-slate-400 uppercase">
                {MAP_SPECS[hud.mapId].name} ·{' '}
                {!hud.isMultiplayer && `${DIFFICULTY_SPECS[hud.difficulty].label} · `}
                {hud.mode === 'gun_upgrade' ? 'GUN UPGRADE' : 'FREE LOADOUT'}
              </div>
            </div>

            {hud.isMultiplayer ? (
              <table className="w-full text-left font-mono-hud text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[10px] tracking-widest text-slate-400 uppercase">
                    <th className="py-2 pr-3">#</th>
                    <th className="py-2 pr-3">OPERATOR</th>
                    <th className="py-2 pr-3">WEAPON</th>
                    <th className="py-2 pr-3 text-right">KILLS</th>
                    <th className="py-2 pr-3 text-right">DEATHS</th>
                    <th className="py-2 pr-3 text-right">HS</th>
                    <th className="py-2 pr-3 text-right">SCORE</th>
                    <th className="py-2 text-right">STATUS</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedScoreboard.map((p, idx) => (
                    <tr key={p.id} className="border-b border-slate-900 text-slate-200">
                      <td className="py-2.5 pr-3 text-slate-400">{idx + 1}</td>
                      <td className="py-2.5 pr-3 font-bold text-white">
                        {p.name}
                        {p.isHost && (
                          <span className="ml-2 bg-amber-400/20 px-1.5 py-0.5 text-[9px] text-amber-300">
                            HOST
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-sky-300">
                        {WEAPON_SPECS[p.activeWeapon].shortName}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-bold text-amber-300">{p.kills}</td>
                      <td className="py-2.5 pr-3 text-right text-slate-400">{p.deaths}</td>
                      <td className="py-2.5 pr-3 text-right text-sky-400">{p.headshots}</td>
                      <td className="py-2.5 pr-3 text-right font-bold text-white">
                        {p.score.toLocaleString()}
                      </td>
                      <td className="py-2.5 text-right">
                        {p.downed ? (
                          <span className="text-rose-400">DOWNED</span>
                        ) : !p.alive ? (
                          <span className="text-amber-400">RESPAWN</span>
                        ) : (
                          <span className="text-emerald-400">ACTIVE</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="grid grid-cols-4 gap-3 font-mono-hud text-xs">
                <div className="bg-slate-900 p-3">
                  <div className="text-[10px] text-slate-400">WAVE</div>
                  <div className="text-xl font-bold text-white">{hud.wave}</div>
                </div>
                <div className="bg-slate-900 p-3">
                  <div className="text-[10px] text-slate-400">KILLS</div>
                  <div className="text-xl font-bold text-sky-400">{hud.kills}</div>
                </div>
                <div className="bg-slate-900 p-3">
                  <div className="text-[10px] text-slate-400">HEADSHOTS</div>
                  <div className="text-xl font-bold text-amber-300">{hud.headshots}</div>
                </div>
                <div className="bg-slate-900 p-3">
                  <div className="text-[10px] text-slate-400">SCORE</div>
                  <div className="text-xl font-bold text-amber-400">{hud.score.toLocaleString()}</div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bottom-Left: Stance/Peek + Armor & Health */}
      <div className="absolute bottom-4 left-4 flex w-64 flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2 bg-slate-950/82 px-3 py-1.5 font-mono-hud text-[10px] font-bold tracking-wider uppercase">
          <span
            className={
              hud.crouching
                ? 'text-amber-300'
                : 'text-slate-400'
            }
          >
            [C/CTRL] {hud.crouching ? 'CROUCHED' : 'STAND'}
          </span>
          <span className="flex items-center gap-1.5">
            <span className={hud.lean < -0.15 ? 'text-sky-300' : 'text-slate-500'}>
              &lt; [Q]
            </span>
            <span className="text-slate-600">PEEK</span>
            <span className={hud.lean > 0.15 ? 'text-sky-300' : 'text-slate-500'}>
              [E] &gt;
            </span>
          </span>
        </div>

        <div className="bg-slate-950/82 p-3">
          <div className="mb-2">
            <div className="mb-1 flex items-center justify-between text-[11px] font-bold tracking-wider">
              <span className="text-sky-400">ARMOR</span>
              <span className="font-mono-hud text-sky-300">{hud.armor}</span>
            </div>
            <div className="h-2 w-full overflow-hidden bg-slate-800">
              <div className="h-full bg-sky-400" style={{ width: `${armorPct}%` }} />
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-[11px] font-bold tracking-wider">
              <span className="text-slate-300">HEALTH</span>
              <span className="font-mono-hud text-base font-bold text-white">{hud.health}</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden bg-slate-800">
              <div className={`h-full ${healthColor}`} style={{ width: `${healthPct}%` }} />
            </div>
          </div>
        </div>
      </div>

      {/* Bottom-Right: Mode-Specific Weapon Display + Ammo */}
      <div className="absolute right-4 bottom-4 flex flex-col items-end gap-2">
        {hud.mode === 'gun_upgrade' ? (
          /* Mode 1: Current Gun -> Next Gun & Kills Progress Bar */
          <div className="w-72 border-r-3 border-amber-400 bg-slate-950/85 px-3.5 py-2.5">
            <div className="mb-1.5 flex items-center justify-between font-mono-hud text-[11px] font-bold tracking-wider">
              <span className="text-amber-300">{activeSpec.shortName}</span>
              <span className="text-slate-400">
                {upg.nextWeapon
                  ? `NEXT: ${WEAPON_SPECS[upg.nextWeapon].shortName} (${killsNeeded} KILLS)`
                  : 'MAX TIER'}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden bg-slate-800">
              <div
                className="h-full bg-amber-400 transition-[width] duration-150"
                style={{ width: `${upgradePct}%` }}
              />
            </div>
            <div className="mt-1 flex justify-between font-mono-hud text-[10px] text-slate-400">
              <span>KILLS: {upg.kills}</span>
              <span>
                {upg.nextThreshold !== null ? `TARGET: ${upg.nextThreshold}` : 'SNIPER UNLOCKED'}
              </span>
            </div>
          </div>
        ) : (
          /* Mode 2: 2-Slot Free Loadout Switcher (Keys 1 & 2) */
          <div className="flex items-center gap-1.5">
            {hud.weapons.map((w) => {
              const isCurrent = w.id === hud.activeWeapon;
              return (
                <div
                  key={`${w.slot}-${w.id}`}
                  className={`px-3 py-1.5 font-mono-hud text-xs font-bold tracking-wide ${
                    isCurrent
                      ? 'border-b-2 border-amber-400 bg-slate-900/95 text-amber-300'
                      : 'bg-slate-950/80 text-slate-300'
                  }`}
                >
                  [{w.slot}] {w.shortName}
                </div>
              );
            })}
          </div>
        )}

        {/* Active Weapon, Magazine & Frag Grenades */}
        <div className="flex items-stretch gap-2">
          <div
            className={`flex flex-col justify-between border-r-2 px-3 py-2 ${
              hud.grenades > 0 && hud.grenadeCooldown <= 0.02
                ? 'border-emerald-400 bg-slate-950/85'
                : 'border-slate-700 bg-slate-950/75 opacity-75'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono-hud text-[10px] font-bold tracking-widest text-emerald-400 uppercase">
                FRAG
              </span>
              <span className="border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono-hud text-[10px] font-bold text-slate-200">
                G
              </span>
            </div>
            <div className="mt-1 flex items-center gap-1.5">
              {Array.from({ length: hud.maxGrenades }).map((_, idx) => {
                const filled = idx < hud.grenades;
                return (
                  <svg
                    key={idx}
                    viewBox="0 0 20 24"
                    className={`h-5 w-4 ${filled ? 'text-emerald-400' : 'text-slate-700'}`}
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <rect x="7" y="1" width="6" height="3" rx="0.5" />
                    <path d="M13 3h2.5v5H14V4.5H13z" />
                    <ellipse cx="10" cy="14" rx="6.5" ry="8" />
                    <line x1="4" y1="11.5" x2="16" y2="11.5" stroke="#090d14" strokeWidth="1.2" />
                    <line x1="4" y1="16.5" x2="16" y2="16.5" stroke="#090d14" strokeWidth="1.2" />
                  </svg>
                );
              })}
              <span className="ml-1 font-mono-hud text-lg leading-none font-bold text-white">
                {hud.grenades}
              </span>
            </div>
          </div>

          <div className="flex items-baseline gap-4 border-r-3 border-amber-400 bg-slate-950/85 px-4 py-2.5">
            <div className="text-right">
              <div className="text-[11px] font-bold tracking-widest text-amber-400 uppercase">
                {activeSpec.name}
              </div>
              <div className="text-[10px] tracking-wider text-slate-400 uppercase">
                {hud.mode === 'gun_upgrade'
                  ? 'R RELOAD · G FRAG · RMB AIM'
                  : '1-2 SWITCH · R RELOAD · G FRAG · RMB AIM'}
              </div>
            </div>
            <div className="font-mono-hud text-3xl leading-none font-bold text-white">
              {activeSlot.mag}
              <span className="ml-1.5 text-lg text-slate-400">
                / {activeSlot.reserve < 0 ? '∞' : activeSlot.reserve}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
