'use client';

import {
  Camera,
  Crosshair,
  Flame,
  Radar,
  Shield,
  Target,
  Zap,
} from 'lucide-react';
import { SCORESTREAK_LIST } from '../game/data/weapons';
import { CrosshairSettings, GameHUDState, ScorestreakId } from '../game/types';
import { MinimapCanvas } from './MinimapCanvas';

interface GameHUDProps {
  hud: GameHUDState;
  showTelemetry?: boolean;
  crosshair?: CrosshairSettings;
  hudScale?: number;
  onTriggerStreak: (id: ScorestreakId) => void;
  onToggleCamera: () => void;
  onResumePointerLock: () => void;
  onSkipKillcam: () => void;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

function getHeadingLabel(yawRad: number): string {
  let deg = ((-yawRad * 180) / Math.PI) % 360;
  if (deg < 0) deg += 360;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(deg / 45) % 8;
  return `${Math.round(deg).toString().padStart(3, '0')}° ${dirs[idx]}`;
}

export function GameHUD({
  hud,
  showTelemetry = false,
  crosshair,
  hudScale = 1,
  onTriggerStreak,
  onToggleCamera,
  onResumePointerLock,
}: GameHUDProps) {
  const showHitmarker =
    hud.lastHitmarker !== null && hud.snapshotTime - hud.lastHitmarker.timestamp < 175;
  const hmType = hud.lastHitmarker?.type;
  const lowHpRatio = Math.max(0, Math.min(1, 1 - hud.hp / Math.max(1, hud.maxHp)));
  const crosshairGap = Math.max(4, Math.min(26, hud.spreadDeg * 3.4));

  return (
    <div className="fixed inset-0 pointer-events-none select-none overflow-hidden z-20">
      {/* Subtle static filmic edge vignette (zero GPU filter cost) */}
      {hud.phase === 'live' && !hud.isSniperScoped && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at 50% 50%, rgba(0,0,0,0) 60%, rgba(5,8,12,0.34) 100%)',
          }}
        />
      )}

      {/* Low-HP Vignette */}
      {lowHpRatio > 0.15 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            boxShadow: `inset 0 0 ${Math.round(lowHpRatio * 140)}px rgba(220, 38, 38, ${lowHpRatio * 0.65})`,
          }}
        />
      )}

      {/* EMP Flashbang blind overlay */}
      {hud.flashedAlpha > 0.02 && (
        <div
          className="fixed inset-0 bg-cyan-50 pointer-events-none"
          style={{ opacity: hud.flashedAlpha }}
        />
      )}

      {/* Concussion peripheral blast haze */}
      {hud.concussionAlpha > 0.02 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            opacity: hud.concussionAlpha * 0.72,
            background:
              'radial-gradient(circle at 50% 50%, rgba(255,244,214,0.08) 28%, rgba(245,158,11,0.34) 72%, rgba(9,12,17,0.82) 100%)',
          }}
        />
      )}

      {/* High Alert / Perimeter Pulse edge warning */}
      {hud.highAlertDir !== null && (
        <div
          className="fixed inset-y-0 w-3 pointer-events-none"
          style={{
            left: hud.highAlertDir > 0 ? 0 : undefined,
            right: hud.highAlertDir <= 0 ? 0 : undefined,
            background: 'rgba(245, 158, 11, 0.72)',
          }}
        />
      )}

      {/* Bodycam lens timestamp & corner mount brackets */}
      {hud.cameraMode === 'BODYCAM' && (
        <div className="fixed inset-0 pointer-events-none bodycam-lines">
          <div className="absolute inset-0" style={{ boxShadow: 'inset 0 0 115px rgba(0,0,0,0.78)' }} />
          <div className="absolute top-4 left-4 w-7 h-7 border-t-2 border-l-2 border-white/40" />
          <div className="absolute top-4 right-4 w-7 h-7 border-t-2 border-r-2 border-white/40" />
          <div className="absolute bottom-4 left-4 w-7 h-7 border-b-2 border-l-2 border-white/40" />
          <div className="absolute bottom-4 right-4 w-7 h-7 border-b-2 border-r-2 border-white/40" />
          <div className="absolute top-6 right-7 flex items-center gap-2 font-mono-num text-[11px] tracking-widest text-amber-300/95 bg-black/75 px-2.5 py-1 border border-amber-500/40">
            <span className="w-2 h-2 rounded-full bg-red-500" />
            REC · AXON-4K // 2041-12-28 · {formatClock(hud.matchElapsedSec)}
          </div>
        </div>
      )}

      {/* Orbital Tungsten Strike Thermal Drone Overlay */}
      {hud.streaksActive.orbitalTargeting && (
        <div className="fixed inset-0 pointer-events-none" style={{ boxShadow: 'inset 0 0 120px rgba(245,158,11,0.35)' }}>
          <div className="absolute inset-0 border-2 border-amber-500/40 m-6" />
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-44 h-44 rounded-full border-2 border-amber-400/80 flex items-center justify-center">
            <div className="w-2 h-2 rounded-full bg-amber-400" />
          </div>
          <div className="absolute bottom-24 left-1/2 -translate-x-1/2 bg-[#090C11]/90 border border-amber-500/60 px-5 py-2 font-display text-lg tracking-wider text-amber-400 uppercase">
            Orbital Strike Targeting · {hud.streaksActive.orbitalStrikesLeft} Rods Left · Click to Drop · WASD Pan · Esc Cancel
          </div>
        </div>
      )}

      {/* Variable Sniper Scope Overlay with mil-dot stadia lines & duplex posts */}
      {hud.isSniperScoped && (
        <div className="fixed inset-0 pointer-events-none flex items-center justify-center bg-black/70">
          <div
            className="w-[74vh] h-[74vh] rounded-full border-4 border-black relative overflow-hidden"
            style={{ boxShadow: '0 0 0 9999px rgba(0,0,0,0.94)' }}
          >
            {/* Thin illuminated crosshairs */}
            <div className="absolute inset-x-0 top-1/2 h-[1px] bg-cyan-200/85" />
            <div className="absolute inset-y-0 left-1/2 w-[1px] bg-cyan-200/85" />
            {/* Duplex outer heavy posts */}
            <div className="absolute left-0 top-1/2 w-[26%] h-[3px] -translate-y-1/2 bg-black/95" />
            <div className="absolute right-0 top-1/2 w-[26%] h-[3px] -translate-y-1/2 bg-black/95" />
            <div className="absolute left-1/2 bottom-0 h-[26%] w-[3px] -translate-x-1/2 bg-black/95" />
            {/* Mil-dot elevation & windage hash marks */}
            {[1, 2, 3, 4].map((step) => (
              <div key={`v-${step}`}>
                <div
                  className="absolute left-1/2 -translate-x-1/2 w-3 h-[1px] bg-cyan-200/85"
                  style={{ top: `calc(50% + ${step * 5.5}%)` }}
                />
                <div
                  className="absolute top-1/2 -translate-y-1/2 h-3 w-[1px] bg-cyan-200/85"
                  style={{ left: `calc(50% + ${step * 5.5}%)` }}
                />
                <div
                  className="absolute top-1/2 -translate-y-1/2 h-3 w-[1px] bg-cyan-200/85"
                  style={{ left: `calc(50% - ${step * 5.5}%)` }}
                />
              </div>
            ))}
            <div className="absolute left-1/2 top-1/2 w-1.5 h-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-400" />
            <div className="absolute bottom-10 left-1/2 -translate-x-1/2 font-mono-num text-[11px] tracking-widest text-cyan-300/90">
              {hud.holdingBreath ? 'BREATH LOCKED' : 'HOLD SHIFT · STEADY'}
            </div>
          </div>
        </div>
      )}

      {/* Projected World Objective Markers */}
      {hud.worldMarkers.map((m) => (
        <div
          key={m.id}
          className="fixed -translate-x-1/2 -translate-y-1/2 flex flex-col items-center pointer-events-none"
          style={{ left: `${m.sx * 100}%`, top: `${m.sy * 100}%` }}
        >
          <div
            className={`px-1.5 py-0.5 text-[11px] font-display font-bold tracking-wider border ${
              m.color === 'cyan'
                ? 'bg-cyan-500/85 text-slate-950 border-cyan-200'
                : m.color === 'red'
                  ? 'bg-red-500/85 text-white border-red-200'
                  : m.color === 'amber'
                    ? 'bg-amber-500/90 text-slate-950 border-amber-200'
                    : 'bg-slate-800/85 text-white border-white/40'
            }`}
          >
            {m.label} {m.sublabel ? `· ${m.sublabel}` : ''}
          </div>
          <span className="font-mono-num text-[10px] text-white/85 drop-shadow">
            {m.distance}m
          </span>
        </div>
      ))}

      {/* Incoming Grenade Warning */}
      {hud.grenadeWarning && (
        <div
          className="fixed -translate-x-1/2 -translate-y-1/2 bg-red-600/90 border border-amber-300 px-2 py-1 text-[11px] font-display font-bold tracking-wider text-white flex items-center gap-1"
          style={{
            left: `${hud.grenadeWarning.sx * 100}%`,
            top: `${hud.grenadeWarning.sy * 100}%`,
          }}
        >
          <Flame className="w-3.5 h-3.5" />
          FRAG {hud.grenadeWarning.distance}m
        </div>
      )}

      {/* Damage Direction Arcs */}
      {hud.damageIndicators.map((d) => {
        const deg = (d.angleRad * 180) / Math.PI;
        return (
          <div
            key={d.id}
            className="fixed left-1/2 top-1/2 w-44 h-44 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
            style={{ transform: `translate(-50%, -50%) rotate(${-deg}deg)`, opacity: d.intensity }}
          >
            <div className="w-10 h-1.5 bg-red-500 mx-auto mt-1 rounded-full" />
          </div>
        );
      })}

      {/* Subtle Static Surge Sheet-Lightning Wash */}
      {hud.lightningFlash > 0.04 && (
        <div
          className="fixed inset-0 pointer-events-none bg-cyan-100"
          style={{ opacity: Math.min(0.22, hud.lightningFlash * 0.22) }}
        />
      )}

      {/* Center Dynamic Reticle & Hitmarkers */}
      {!hud.isSniperScoped && !hud.streaksActive.orbitalTargeting && hud.phase === 'live' && (
        <div
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
          style={{ opacity: crosshair?.opacity ?? 0.9, transform: `translate(-50%, -50%) scale(${hudScale})` }}
        >
          {/* Center dot */}
          <div
            className="rounded-full shadow"
            style={{
              width: `${Math.max(2, (crosshair?.thickness ?? 2) + 1)}px`,
              height: `${Math.max(2, (crosshair?.thickness ?? 2) + 1)}px`,
              backgroundColor: crosshair?.color ?? '#f59e0b',
            }}
          />
          {/* Reticle ticks honoring style/gap/thickness/color */}
          {crosshair?.style !== 'dot' && (
            <>
              {crosshair?.style !== 't_shape' && (
                <div
                  className="absolute left-1/2 h-2.5 -translate-x-1/2"
                  style={{
                    bottom: `${(crosshair?.gap ?? crosshairGap) + (crosshair?.style === 'dynamic' ? crosshairGap * 0.35 : 0)}px`,
                    width: `${crosshair?.thickness ?? 2}px`,
                    backgroundColor: crosshair?.color ?? '#ffffff',
                  }}
                />
              )}
              <div
                className="absolute left-1/2 h-2.5 -translate-x-1/2"
                style={{
                  top: `${(crosshair?.gap ?? crosshairGap) + (crosshair?.style === 'dynamic' ? crosshairGap * 0.35 : 0)}px`,
                  width: `${crosshair?.thickness ?? 2}px`,
                  backgroundColor: crosshair?.color ?? '#ffffff',
                }}
              />
              <div
                className="absolute top-1/2 w-2.5 -translate-y-1/2"
                style={{
                  right: `${(crosshair?.gap ?? crosshairGap) + (crosshair?.style === 'dynamic' ? crosshairGap * 0.35 : 0)}px`,
                  height: `${crosshair?.thickness ?? 2}px`,
                  backgroundColor: crosshair?.color ?? '#ffffff',
                }}
              />
              <div
                className="absolute top-1/2 w-2.5 -translate-y-1/2"
                style={{
                  left: `${(crosshair?.gap ?? crosshairGap) + (crosshair?.style === 'dynamic' ? crosshairGap * 0.35 : 0)}px`,
                  height: `${crosshair?.thickness ?? 2}px`,
                  backgroundColor: crosshair?.color ?? '#ffffff',
                }}
              />
            </>
          )}

          {/* Classic Hitmarker X */}
          {showHitmarker && (
            <div
              className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 ${
                hmType === 'headshot'
                  ? 'w-7 h-7 rotate-45 border-2 border-cyan-300'
                  : 'w-6 h-6'
              }`}
            >
              <div
                className={`absolute left-1/2 top-0 w-[2px] h-full -translate-x-1/2 rotate-45 ${
                  hmType === 'kill'
                    ? 'bg-red-500 w-[3px]'
                    : hmType === 'headshot'
                      ? 'bg-amber-400'
                      : 'bg-white'
                }`}
              />
              <div
                className={`absolute left-1/2 top-0 w-[2px] h-full -translate-x-1/2 -rotate-45 ${
                  hmType === 'kill'
                    ? 'bg-red-500 w-[3px]'
                    : hmType === 'headshot'
                      ? 'bg-amber-400'
                      : 'bg-white'
                }`}
              />
            </div>
          )}
        </div>
      )}

      {/* TPP Barrel-Obstruction Parallax Indicator */}
      {hud.barrelObstructed && hud.cameraMode === 'TPP' && hud.phase === 'live' && (
        <div
          className="fixed -translate-x-1/2 -translate-y-1/2 pointer-events-none"
          style={{ left: `${hud.barrelObstructed.sx * 100}%`, top: `${hud.barrelObstructed.sy * 100}%` }}
        >
          <div className="w-3 h-3 rounded-full border border-red-400 bg-red-500/35" />
        </div>
      )}

      {/* Optional live developer diagnostics strip (Settings -> Telemetry) */}
      {showTelemetry && (
        <div className="fixed bottom-1.5 left-1/2 -translate-x-1/2 pointer-events-none bg-black/75 border border-white/15 px-3 py-0.5 font-mono-num text-[10px] tracking-wider text-slate-300 flex items-center gap-3 whitespace-nowrap">
          <span className="text-cyan-300">{hud.fps} FPS</span>
          <span>{hud.frameTimeMs.toFixed(1)} ms</span>
          <span>SIM {hud.simTimeMs.toFixed(2)} ms</span>
          <span>DRAW {hud.drawCalls}</span>
          <span>TRIS {hud.triangles.toLocaleString()}</span>
          <span>GEO {hud.geometries}</span>
          <span>TEX {hud.textures}</span>
          <span>ACT {hud.activeActors}</span>
          <span>FX {hud.activeParticles}</span>
        </div>
      )}

      {/* Score & Kill Popups slightly below center */}
      <div className="fixed left-1/2 top-[60%] -translate-x-1/2 flex flex-col items-center gap-1 pointer-events-none">
        {hud.popups.slice(0, 3).map((p) => (
          <div
            key={p.id}
            className={`font-display text-base font-bold tracking-wider uppercase drop-shadow ${
              p.accent === 'cyan'
                ? 'text-cyan-300'
                : p.accent === 'amber'
                  ? 'text-amber-400'
                  : p.accent === 'red'
                    ? 'text-red-400'
                    : 'text-white'
            }`}
          >
            {p.points > 0 ? `+${p.points} ` : ''}{p.label}
          </div>
        ))}
      </div>

      {/* Survival Interact Prompt */}
      {hud.interactPrompt && (
        <div className="fixed left-1/2 bottom-28 -translate-x-1/2 bg-[#090C11]/92 border border-amber-500/60 px-5 py-2 font-display text-lg tracking-wider text-white">
          <span className={hud.interactPrompt.affordable ? 'text-amber-400' : 'text-red-400'}>
            {hud.interactPrompt.label}
          </span>
          {hud.interactPrompt.cost !== undefined && (
            <span className="ml-3 font-mono-num text-sm text-slate-300">
              {hud.interactPrompt.cost} CR
            </span>
          )}
        </div>
      )}

      {/* Top-Left: Circular Radar Minimap */}
      <div className="fixed top-4 left-4 flex flex-col items-start gap-2">
        <MinimapCanvas
          mapId={hud.mapId}
          playerPos={hud.playerPos}
          playerYawRad={hud.playerYawRad}
          blips={hud.minimapBlips}
          sweepAngle={hud.minimapSweepAngle}
          reconActive={hud.streaksActive.reconDroneSec > 0}
          staticNoise={hud.minimapStaticNoise}
        />
        {hud.staticSurgeActive && (
          <div className="bg-[#090C11]/90 border border-cyan-400/60 px-2.5 py-0.5 text-[11px] font-display font-bold tracking-widest text-cyan-300 uppercase">
            Static Surge · {hud.staticSurgeRemaining}s
          </div>
        )}
      </div>

      {/* Top-Center: Compass & Match Score Banner */}
      <div className="fixed top-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5">
        <div className="bg-[#090C11]/85 border border-white/12 px-4 py-0.5 font-mono-num text-xs tracking-widest text-slate-300">
          {getHeadingLabel(hud.playerYawRad)}
        </div>

        {hud.mode === 'SURVIVAL' ? (
          <div className="flex items-center gap-4 bg-[#090C11]/88 border border-amber-500/35 px-5 py-1.5 clip-tac-sm">
            <div className="text-center">
              <div className="text-[10px] tracking-widest text-slate-400 uppercase">Wave</div>
              <div className="font-display text-2xl font-bold leading-none text-amber-400 font-mono-num">
                {hud.wave}
              </div>
            </div>
            <div className="h-6 w-[1px] bg-white/15" />
            <div className="text-center">
              <div className="text-[10px] tracking-widest text-slate-400 uppercase">
                {hud.waveIntermissionSec > 0 ? 'Next Wave' : 'Hostiles'}
              </div>
              <div className="font-display text-2xl font-bold leading-none text-white font-mono-num">
                {hud.waveIntermissionSec > 0 ? `${hud.waveIntermissionSec}s` : hud.infectedRemaining}
              </div>
            </div>
            <div className="h-6 w-[1px] bg-white/15" />
            <div className="text-center">
              <div className="text-[10px] tracking-widest text-slate-400 uppercase">Credits</div>
              <div className="font-display text-2xl font-bold leading-none text-cyan-300 font-mono-num">
                {hud.credits}
              </div>
            </div>
          </div>
        ) : hud.mode === 'RANGE' ? (
          <div className="flex items-center gap-4 bg-[#090C11]/88 border border-cyan-500/35 px-5 py-1.5 clip-tac-sm">
            <span className="font-display text-lg font-bold tracking-wider text-cyan-300 uppercase">
              Live Firing Range
            </span>
            <span className="text-xs text-slate-400 font-mono-num">10M · 25M · 50M</span>
          </div>
        ) : (
          <div className="flex items-center gap-3 bg-[#090C11]/88 border border-white/15 px-4 py-1.5 clip-tac-sm">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold tracking-widest text-cyan-300 uppercase">Helio</span>
              <span className="font-display text-2xl font-bold leading-none text-white font-mono-num">
                {hud.scoreHelio}
              </span>
            </div>
            <div className="px-2.5 py-0.5 bg-slate-900 border border-white/10 font-mono-num text-sm font-semibold text-amber-400">
              {formatClock(hud.timeRemainingSec)}
            </div>
            <div className="flex items-center gap-2">
              <span className="font-display text-2xl font-bold leading-none text-white font-mono-num">
                {hud.scoreBrine}
              </span>
              <span className="text-[10px] font-bold tracking-widest text-red-400 uppercase">Brine</span>
            </div>
          </div>
        )}

        {/* Objective pips for DOM */}
        {hud.mode === 'DOM' && (
          <div className="flex items-center gap-2">
            {hud.objectives.map((o) => (
              <div
                key={o.id}
                className={`w-7 h-7 flex items-center justify-center font-display text-sm font-bold border ${
                  o.owner === 'helio'
                    ? 'bg-cyan-500/85 border-cyan-200 text-slate-950'
                    : o.owner === 'brine'
                      ? 'bg-red-500/85 border-red-200 text-white'
                      : o.owner === 'contested'
                        ? 'bg-amber-500/90 border-amber-200 text-slate-950'
                        : 'bg-[#090C11]/85 border-white/25 text-slate-200'
                }`}
              >
                {o.label}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Top-Right: Killfeed */}
      <div className="fixed top-4 right-4 flex flex-col items-end gap-1.5 max-w-xs">
        {hud.killfeed.slice(0, 5).map((k) => (
          <div
            key={k.id}
            className="bg-[#090C11]/85 border border-white/10 px-2.5 py-1 flex items-center gap-1.5 text-xs whitespace-nowrap"
          >
            <span className={k.killerFaction === 'helio' ? 'text-cyan-300 font-semibold' : 'text-red-400 font-semibold'}>
              {k.killerName}
            </span>
            <span className="text-[10px] font-mono-num text-slate-400">
              [{k.isHeadshot ? 'HS ' : ''}{k.weaponCode}]
            </span>
            <span className={k.victimFaction === 'helio' ? 'text-cyan-300/85' : 'text-red-400/85'}>
              {k.victimName}
            </span>
          </div>
        ))}
      </div>

      {/* Right Edge: Stacked Scorestreaks */}
      {hud.mode !== 'RANGE' && (
        <div className="fixed right-4 top-1/2 -translate-y-1/2 flex flex-col gap-2 pointer-events-auto">
          {SCORESTREAK_LIST.map((s) => {
            const ready = hud.streaksReady[s.id];
            const progress = Math.min(1, hud.streakPoints / s.cost);
            const Icon = s.id === 'recon_drone' ? Radar : s.id === 'auto_turret' ? Target : Zap;
            return (
              <button
                key={s.id}
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTriggerStreak(s.id);
                }}
                aria-label={`${s.name} hotkey ${s.hotkey}`}
                className={`w-12 h-12 border flex flex-col items-center justify-center relative transition-colors ${
                  ready
                    ? 'bg-amber-500/90 border-amber-200 text-slate-950 cursor-pointer'
                    : 'bg-[#090C11]/80 border-white/15 text-slate-400 cursor-default'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="text-[9px] font-mono-num font-bold mt-0.5">[{s.hotkey}]</span>
                {!ready && (
                  <div
                    className="absolute bottom-0 left-0 h-0.5 bg-amber-500"
                    style={{ width: `${progress * 100}%` }}
                  />
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Bottom-Left: Health, Stance, Sprint */}
      <div className="fixed bottom-5 left-5 bg-[#090C11]/88 border border-white/15 px-4 py-2.5 clip-tac-sm flex flex-col gap-1.5 w-52">
        <div className="flex items-end justify-between">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[11px] font-bold tracking-widest text-slate-300 uppercase">HP</span>
            <span
              className={`font-display text-4xl font-bold leading-none font-mono-num ${
                hud.hp < 35 ? 'text-red-400' : 'text-white'
              }`}
            >
              {hud.hp}
            </span>
          </div>
          <span className="font-mono-num text-[11px] font-semibold tracking-widest text-cyan-300 uppercase">
            {hud.stance}
          </span>
        </div>
        <div className="h-2 bg-slate-800 border border-white/15 overflow-hidden">
          <div
            className={`h-full transition-all duration-100 ${hud.hp < 35 ? 'bg-red-500' : 'bg-cyan-400'}`}
            style={{ width: `${Math.min(100, (hud.hp / hud.maxHp) * 100)}%` }}
          />
        </div>
        <div className="h-1 bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-amber-400"
            style={{ width: `${hud.tacSprintEnergy * 100}%` }}
          />
        </div>
      </div>

      {/* Bottom-Center: Firing Range Stats */}
      {hud.rangeStats && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 bg-[#090C11]/88 border border-white/15 px-5 py-2 flex items-center gap-6">
          <div className="text-center">
            <div className="text-[10px] tracking-widest text-slate-400 uppercase">Last Hit</div>
            <div className="font-display text-2xl font-bold text-amber-400 font-mono-num leading-none">
              {hud.rangeStats.lastDamage}
            </div>
          </div>
          <div className="text-center">
            <div className="text-[10px] tracking-widest text-slate-400 uppercase">Zone</div>
            <div className="font-display text-xl font-bold text-white uppercase leading-none">
              {hud.rangeStats.lastZone ?? '--'}
            </div>
          </div>
          <div className="text-center">
            <div className="text-[10px] tracking-widest text-slate-400 uppercase">Range</div>
            <div className="font-display text-xl font-bold text-cyan-300 font-mono-num leading-none">
              {hud.rangeStats.lastDistance}m
            </div>
          </div>
          <div className="text-center">
            <div className="text-[10px] tracking-widest text-slate-400 uppercase">DPS</div>
            <div className="font-display text-2xl font-bold text-white font-mono-num leading-none">
              {hud.rangeStats.dps}
            </div>
          </div>
        </div>
      )}

      {/* Bottom-Right: Weapon, Ammo, Grenades, Camera Angle */}
      <div className="fixed bottom-5 right-5 flex flex-col items-end gap-1.5">
        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleCamera();
            }}
            aria-label="Switch camera perspective"
            className="flex items-center gap-1.5 bg-[#090C11]/88 border border-white/15 px-2.5 py-1 text-[11px] font-mono-num text-cyan-300 hover:border-cyan-400/70 transition-colors cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5" />
            {hud.cameraMode} {hud.cameraMode === 'TPP' ? (hud.shoulderSide > 0 ? 'R' : 'L') : ''} [V]
          </button>
        </div>

        <div className="bg-[#090C11]/88 border border-white/15 px-4 py-2.5 clip-tac-sm flex items-end gap-4">
          <div className="flex flex-col items-start">
            <span className="font-mono-num text-[10px] tracking-widest text-amber-400">
              {hud.weaponCode}
            </span>
            <span className="font-display text-xl font-bold tracking-wide text-white leading-none">
              {hud.weaponName}
            </span>
            <div className="flex items-center gap-3 mt-1.5 text-[11px] font-mono-num text-slate-300">
              <span className="flex items-center gap-1">
                <Flame className="w-3 h-3 text-red-400" />
                G:{hud.grenades}
              </span>
              <span className="flex items-center gap-1">
                <Shield className="w-3 h-3 text-cyan-400" />
                4:{hud.tacticalCount}
              </span>
            </div>
          </div>

          <div className="text-right">
            <div className="font-display text-4xl font-bold leading-none text-white font-mono-num">
              {hud.reloading ? 'RLD' : hud.ammo}
            </div>
            <div className="font-mono-num text-xs text-slate-400 mt-0.5">
              / {hud.reserveAmmo}
            </div>
          </div>
        </div>
        {hud.reloading && (
          <div className="w-40 h-1 bg-slate-800 overflow-hidden">
            <div className="h-full bg-amber-400" style={{ width: `${hud.reloadProgress * 100}%` }} />
          </div>
        )}
      </div>

      {/* Subtle Pointer Lock click-to-aim prompt when unlocked inside sandbox */}
      {!hud.pointerLocked && hud.phase === 'live' && !hud.streaksActive.orbitalTargeting && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 pointer-events-auto">
          <button
            type="button"
            onClick={onResumePointerLock}
            className="bg-[#090C11]/90 border border-amber-500/60 px-4 py-1.5 flex items-center gap-2 text-xs font-display font-bold tracking-widest text-amber-400 uppercase hover:bg-amber-500 hover:text-slate-950 transition-colors cursor-pointer"
          >
            <Crosshair className="w-3.5 h-3.5" />
            {hud.usingDragFallback ? 'Drag Mouse to Aim · Click to Lock' : 'Click to Lock Aim'}
          </button>
        </div>
      )}
    </div>
  );
}
