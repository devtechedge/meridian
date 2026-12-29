'use client';

import { DEFAULT_KEYBINDS, formatKeyCode } from '../game/core/InputManager';
import { KillcamHUDState } from '../game/types';

interface KillcamBarProps {
  killcam: KillcamHUDState;
  keybinds?: Record<string, string>;
  onSkip: () => void;
}

export function KillcamBar({ killcam, keybinds, onSkip }: KillcamBarProps) {
  const safeRemaining = Math.max(0, killcam.timeRemaining);
  const progress =
    killcam.duration > 0
      ? Math.max(0, Math.min(1, 1 - safeRemaining / killcam.duration))
      : 0;
  const skipPrimary = formatKeyCode(keybinds?.jump ?? DEFAULT_KEYBINDS.jump);
  const skipSecondary = formatKeyCode(keybinds?.interact ?? DEFAULT_KEYBINDS.interact);

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between p-6"
    >
      <div className="flex items-center justify-between border-b border-amber-500/40 bg-[#090C11]/85 px-6 py-3">
        <div>
          <div className="text-[11px] font-mono-num tracking-widest text-amber-400 uppercase">
            {killcam.isFinal
              ? `FINAL KILLCAM · ${killcam.playbackRate.toFixed(2).replace(/0$/, '')}x SLOW-MO`
              : `KILLCAM REPLAY · ${killcam.playbackRate.toFixed(2).replace(/0$/, '')}x`}
          </div>
          <div className="font-display text-3xl font-bold text-white tracking-wide uppercase">
            {killcam.isEnvironmental ? (
              'Eliminated · Hazard'
            ) : (
              <>
                Eliminated by{' '}
                <span className={killcam.killerFaction === 'helio' ? 'text-cyan-300' : 'text-red-400'}>
                  {killcam.killerName}
                </span>
              </>
            )}
          </div>
        </div>
        <div className="text-right">
          <div className="font-mono-num text-sm text-amber-300 font-semibold">
            {killcam.weaponName} {killcam.isHeadshot ? '· HEADSHOT' : ''}
            {killcam.distanceM !== undefined ? ` · ${Math.round(killcam.distanceM)}m` : ''}
          </div>
          <div className="text-xs font-mono-num text-slate-400 mt-0.5 flex items-center justify-end gap-3">
            {killcam.killerHp !== undefined && !killcam.isEnvironmental && (
              <span className="text-cyan-300">HP LEFT {Math.max(0, Math.round(killcam.killerHp))}</span>
            )}
            <span>{safeRemaining.toFixed(1)}s</span>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2 bg-[#090C11]/85 border border-white/15 px-6 py-3">
        <div className="w-full h-1 bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-amber-400 transition-[width] duration-75 linear"
            style={{ width: `${progress * 100}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-xs font-mono-num text-slate-300">
          <span>OCULAR PLAYBACK</span>
          {killcam.canSkip && (
            <button
              type="button"
              onClick={onSkip}
              className="pointer-events-auto text-amber-400 hover:text-amber-300 uppercase tracking-wider cursor-pointer"
            >
              Skip Replay [{skipPrimary} / {skipSecondary}]
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
