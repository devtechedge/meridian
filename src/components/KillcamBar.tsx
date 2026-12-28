'use client';

import { KillcamHUDState } from '../game/types';

interface KillcamBarProps {
  killcam: KillcamHUDState;
  onSkip: () => void;
}

export function KillcamBar({ killcam, onSkip }: KillcamBarProps) {
  const progress =
    killcam.duration > 0
      ? Math.max(0, Math.min(1, 1 - killcam.timeRemaining / killcam.duration))
      : 0;

  return (
    <div className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between p-6">
      <div className="flex items-center justify-between border-b border-amber-500/40 bg-[#090C11]/85 px-6 py-3">
        <div>
          <div className="text-[11px] font-mono-num tracking-widest text-amber-400 uppercase">
            {killcam.isFinal ? 'FINAL KILLCAM · 0.5x SLOW-MO' : 'KILLCAM REPLAY · 0.75x'}
          </div>
          <div className="font-display text-3xl font-bold text-white tracking-wide uppercase">
            Eliminated by{' '}
            <span className={killcam.killerFaction === 'helio' ? 'text-cyan-300' : 'text-red-400'}>
              {killcam.killerName}
            </span>
          </div>
        </div>
        <div className="text-right">
          <div className="font-mono-num text-sm text-amber-300 font-semibold">
            {killcam.weaponName} {killcam.isHeadshot ? '· HEADSHOT' : ''}
          </div>
          <div className="text-xs font-mono-num text-slate-400 mt-0.5">
            {killcam.timeRemaining.toFixed(1)}s
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2 bg-[#090C11]/85 border border-white/15 px-6 py-3">
        <div className="w-full h-1 bg-slate-800 overflow-hidden">
          <div className="h-full bg-amber-400" style={{ width: `${progress * 100}%` }} />
        </div>
        <div className="flex items-center justify-between text-xs font-mono-num text-slate-300">
          <span>OCULAR PLAYBACK</span>
          {killcam.canSkip && (
            <button
              type="button"
              onClick={onSkip}
              className="pointer-events-auto text-amber-400 hover:text-amber-300 uppercase tracking-wider cursor-pointer"
            >
              Skip Replay [Space / F]
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
