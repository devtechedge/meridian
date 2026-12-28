'use client';

interface PauseOverlayProps {
  visible: boolean;
  onResume: () => void;
  onRestart: () => void;
  onOpenSettings: () => void;
  onReturnMenu: () => void;
}

export function PauseOverlay({
  visible,
  onResume,
  onRestart,
  onOpenSettings,
  onReturnMenu,
}: PauseOverlayProps) {
  if (!visible) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70">
      <div className="w-[min(420px,92vw)] bg-[#0B0F16] border border-white/15 p-7 clip-tac flex flex-col gap-3">
        <div className="mb-2">
          <div className="text-[11px] font-mono-num tracking-widest text-amber-400 uppercase">
            Match Paused
          </div>
          <h2 className="font-display text-4xl font-bold text-white tracking-wide uppercase">
            Meridian
          </h2>
        </div>

        <button
          type="button"
          onClick={onResume}
          className="w-full py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-xl font-bold tracking-wider uppercase transition-colors cursor-pointer clip-tac-sm"
        >
          Resume Match
        </button>
        <button
          type="button"
          onClick={onRestart}
          className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-white border border-white/10 font-display text-lg font-semibold tracking-wider uppercase transition-colors cursor-pointer"
        >
          Restart Match
        </button>
        <button
          type="button"
          onClick={onOpenSettings}
          className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-white border border-white/10 font-display text-lg font-semibold tracking-wider uppercase transition-colors cursor-pointer"
        >
          Settings
        </button>
        <button
          type="button"
          onClick={onReturnMenu}
          className="w-full py-2.5 bg-transparent hover:bg-red-950/60 text-red-400 border border-red-500/35 font-display text-lg font-semibold tracking-wider uppercase transition-colors cursor-pointer"
        >
          Leave to Menu
        </button>

        <div className="mt-3 pt-3 border-t border-white/10 text-[11px] font-mono-num text-slate-400 leading-relaxed">
          WASD Move · Shift Sprint · C Slide/Crouch · Z Prone · Q/E Lean · V FPP/TPP · X Shoulder · B Bodycam · R Reload · F Blade · G Frag · 4 Tactical · 5/6/7 Streaks
        </div>
      </div>
    </div>
  );
}
