'use client';

import { useEffect, useRef, useState } from 'react';
import { DEFAULT_KEYBINDS, formatKeyCode } from '../game/core/InputManager';

interface PauseOverlayMatchContext {
  mapName: string;
  mode: string;
  scoreLabel?: string;
  timeLabel?: string;
}

interface PauseOverlayProps {
  visible: boolean;
  keybinds?: Record<string, string>;
  matchContext?: PauseOverlayMatchContext;
  onHoverCue?: () => void;
  onResume: () => void;
  onRestart: () => void;
  onOpenSettings: () => void;
  onReturnMenu: () => void;
}

export function PauseOverlay({
  visible,
  keybinds,
  matchContext,
  onHoverCue,
  onResume,
  onRestart,
  onOpenSettings,
  onReturnMenu,
}: PauseOverlayProps) {
  const [confirmAction, setConfirmAction] = useState<'restart' | 'menu' | null>(null);
  const resumeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!visible) {
      setConfirmAction(null);
      return;
    }
    resumeBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (confirmAction) {
          setConfirmAction(null);
        } else {
          onResume();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, confirmAction, onResume]);

  if (!visible) return null;

  const kb = (action: keyof typeof DEFAULT_KEYBINDS) =>
    formatKeyCode(keybinds?.[action] ?? DEFAULT_KEYBINDS[action]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
    >
      <div className="w-[min(420px,92vw)] bg-[#0B0F16] border border-white/15 p-7 clip-tac flex flex-col gap-3">
        <div className="mb-1">
          <div className="text-[11px] font-mono-num tracking-widest text-amber-400 uppercase">
            Match Paused
          </div>
          <h2
            id="pause-dialog-title"
            className="font-display text-4xl font-bold text-white tracking-wide uppercase"
          >
            Meridian
          </h2>
          {matchContext && (
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] font-mono-num text-slate-300 uppercase">
              <span>{matchContext.mapName}</span>
              <span className="text-slate-600">·</span>
              <span>{matchContext.mode}</span>
              {matchContext.scoreLabel && (
                <>
                  <span className="text-slate-600">·</span>
                  <span className="text-cyan-300">{matchContext.scoreLabel}</span>
                </>
              )}
              {matchContext.timeLabel && (
                <>
                  <span className="text-slate-600">·</span>
                  <span className="text-amber-300">{matchContext.timeLabel}</span>
                </>
              )}
            </div>
          )}
        </div>

        <button
          ref={resumeBtnRef}
          type="button"
          onMouseEnter={onHoverCue}
          onClick={onResume}
          className="w-full py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-xl font-bold tracking-wider uppercase transition-colors cursor-pointer clip-tac-sm"
        >
          Resume Match
        </button>
        <button
          type="button"
          onMouseEnter={onHoverCue}
          onClick={() => {
            if (confirmAction === 'restart') {
              setConfirmAction(null);
              onRestart();
            } else {
              setConfirmAction('restart');
            }
          }}
          className={`w-full py-2.5 border font-display text-lg font-semibold tracking-wider uppercase transition-colors cursor-pointer ${
            confirmAction === 'restart'
              ? 'bg-amber-500/25 border-amber-400 text-amber-200 hover:bg-amber-500/35'
              : 'bg-slate-800 hover:bg-slate-700 text-white border-white/10'
          }`}
        >
          {confirmAction === 'restart' ? 'Click Again to Restart' : 'Restart Match'}
        </button>
        <button
          type="button"
          onMouseEnter={onHoverCue}
          onClick={onOpenSettings}
          className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-white border border-white/10 font-display text-lg font-semibold tracking-wider uppercase transition-colors cursor-pointer"
        >
          Settings
        </button>
        <button
          type="button"
          onMouseEnter={onHoverCue}
          onClick={() => {
            if (confirmAction === 'menu') {
              setConfirmAction(null);
              onReturnMenu();
            } else {
              setConfirmAction('menu');
            }
          }}
          className={`w-full py-2.5 border font-display text-lg font-semibold tracking-wider uppercase transition-colors cursor-pointer ${
            confirmAction === 'menu'
              ? 'bg-red-600/80 border-red-300 text-white hover:bg-red-600'
              : 'bg-transparent hover:bg-red-950/60 text-red-400 border-red-500/35'
          }`}
        >
          {confirmAction === 'menu' ? 'Click Again to Leave' : 'Leave to Menu'}
        </button>

        <div className="mt-2 pt-3 border-t border-white/10 text-[11px] font-mono-num text-slate-400 leading-relaxed">
          {kb('moveForward')}{kb('moveLeft')}{kb('moveBackward')}{kb('moveRight')} Move · {kb('sprint')} Sprint · {kb('crouch')} Slide/Crouch · {kb('prone')} Prone · {kb('leanLeft')}/{kb('leanRight')} Lean · {kb('toggleCamera')} FPP/TPP · {kb('swapShoulder')} Shoulder · {kb('toggleBodycam')} Bodycam · {kb('reload')} Reload · {kb('interact')} Blade · {kb('grenade')} Frag · {kb('tactical')} Tactical · {kb('streakRecon')}/{kb('streakTurret')}/{kb('streakOrbital')} Streaks
        </div>
      </div>
    </div>
  );
}
