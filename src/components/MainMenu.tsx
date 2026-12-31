'use client';

import { useEffect } from 'react';
import { Crosshair, Play, Settings, Shield, Sliders, Trophy } from 'lucide-react';
import { DEFAULT_KEYBINDS, formatKeyCode } from '../game/core/InputManager';
import { MAP_LIST } from '../game/data/maps';
import { WEAPONS } from '../game/data/weapons';
import { BotDifficulty, GameMode, MapId, SavedProfile } from '../game/types';

interface MainMenuProps {
  profile: SavedProfile;
  selectedMap: MapId;
  selectedMode: GameMode;
  selectedDifficulty: BotDifficulty;
  onSelectMap: (id: MapId) => void;
  onSelectMode: (mode: GameMode) => void;
  onSelectDifficulty: (diff: BotDifficulty) => void;
  onDeploy: () => void;
  onOpenGunsmith: () => void;
  onOpenRange: () => void;
  onOpenBarracks: () => void;
  onOpenSettings: () => void;
  onHoverCue: () => void;
}

const MODES: Array<{ id: GameMode; label: string; desc: string }> = [
  { id: 'TDM', label: 'TDM', desc: '6v6 to 75 eliminations' },
  { id: 'DOM', label: 'Dom.', desc: 'Capture A, B, C beacons' },
  { id: 'HP', label: 'Hardpoint', desc: 'Rotating 45s zone' },
  { id: 'KC', label: 'Kill Conf.', desc: 'Confirm enemy dog tags' },
  { id: 'SEARCH', label: 'S&D', desc: '1-life bomb rounds to 6' },
  { id: 'GUNGAME', label: 'Gun Game', desc: '8-weapon escalation ladder' },
  { id: 'SURVIVAL', label: 'Fracture', desc: 'Wave survival & economy' },
];

const DIFFS: BotDifficulty[] = ['recruit', 'regular', 'veteran', 'apex'];

export function MainMenu({
  profile,
  selectedMap,
  selectedMode,
  selectedDifficulty,
  onSelectMap,
  onSelectMode,
  onSelectDifficulty,
  onDeploy,
  onOpenGunsmith,
  onOpenRange,
  onOpenBarracks,
  onOpenSettings,
  onHoverCue,
}: MainMenuProps) {
  const safeIdx = Math.max(0, Math.min(profile.loadouts.length - 1, profile.activeLoadoutIndex));
  const activeLoadout = profile.loadouts[safeIdx] ?? profile.loadouts[0];
  const primaryDef = WEAPONS[activeLoadout.primaryWeapon] ?? WEAPONS.ar41_vexor;
  const currentMap = MAP_LIST.find((m) => m.id === selectedMap) ?? MAP_LIST[0];
  const currentMode = MODES.find((m) => m.id === selectedMode) ?? MODES[0];

  const kb = (action: keyof typeof DEFAULT_KEYBINDS) =>
    formatKeyCode(profile.settings.keybinds?.[action] ?? DEFAULT_KEYBINDS[action]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Enter' && !e.repeat) {
        onDeploy();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDeploy]);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between overflow-y-auto">
      {/* Subtle directional dark scrim on left flank for sharp contrast */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(8,11,16,0.88) 0%, rgba(8,11,16,0.52) 42%, rgba(8,11,16,0.12) 100%)',
        }}
      />

      {/* Top Navigation Bar */}
      <header className="relative z-10 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 sm:px-7 py-3.5 sm:py-5 pointer-events-auto">
        <div className="font-display text-xl sm:text-2xl font-bold tracking-[0.14em] text-white uppercase whitespace-nowrap shrink-0">
          Meridian
        </div>

        <nav
          aria-label="Primary navigation"
          className="flex flex-wrap items-center gap-x-4 gap-y-1.5 sm:gap-6 text-xs sm:text-sm font-display font-bold tracking-[0.1em] sm:tracking-[0.12em] uppercase"
        >
          <span className="text-amber-400 border-b-2 border-amber-400 pb-1 whitespace-nowrap shrink-0">
            Lobby
          </span>
          <button
            type="button"
            onMouseEnter={onHoverCue}
            onClick={onOpenGunsmith}
            className="flex items-center gap-1.5 text-slate-300 hover:text-white pb-1 border-b-2 border-transparent hover:border-white/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sliders className="w-3.5 h-3.5" />
            Gunsmith
          </button>
          <button
            type="button"
            onMouseEnter={onHoverCue}
            onClick={onOpenRange}
            className="flex items-center gap-1.5 text-slate-300 hover:text-white pb-1 border-b-2 border-transparent hover:border-white/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Crosshair className="w-3.5 h-3.5" />
            Range
          </button>
          <button
            type="button"
            onMouseEnter={onHoverCue}
            onClick={onOpenBarracks}
            className="flex items-center gap-1.5 text-slate-300 hover:text-white pb-1 border-b-2 border-transparent hover:border-white/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trophy className="w-3.5 h-3.5" />
            Barracks
          </button>
          <button
            type="button"
            onMouseEnter={onHoverCue}
            onClick={onOpenSettings}
            className="flex items-center gap-1.5 text-slate-300 hover:text-white pb-1 border-b-2 border-transparent hover:border-white/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            Settings
          </button>
        </nav>

        <div className="hidden md:flex items-center gap-3 font-mono-num text-xs text-slate-300 shrink-0">
          <span className="text-amber-400 font-semibold">RANK {profile.career.rank}</span>
          <span className="text-slate-600">·</span>
          <span>{profile.callsign}</span>
        </div>
      </header>

      {/* Main Content: Left-anchored Title Lockup + Lobby Panel */}
      <div className="relative z-10 px-4 sm:px-7 pb-4 flex flex-col gap-4 sm:gap-5 max-w-[520px] pointer-events-auto">
        <div>
          <svg
            viewBox="0 0 380 86"
            className="w-[340px] max-w-full h-auto"
            aria-label="Meridian Static Line"
          >
            <rect x="0" y="6" width="5" height="68" fill="#F59E0B" />
            <text
              x="16"
              y="50"
              fill="#FFFFFF"
              fontFamily="var(--font-display), sans-serif"
              fontSize="54"
              fontWeight="700"
              letterSpacing="5"
            >
              MERIDIAN
            </text>
            <line x1="16" y1="60" x2="292" y2="60" stroke="#22D3EE" strokeWidth="2" opacity="0.85" />
            <text
              x="18"
              y="77"
              fill="#CBD5E1"
              fontFamily="var(--font-mono), monospace"
              fontSize="13"
              fontWeight="600"
              letterSpacing="6"
            >
              STATIC LINE · 2041
            </text>
          </svg>
          <p className="text-sm text-slate-300 mt-1 max-w-md leading-relaxed">
            {currentMap.description}
          </p>
        </div>

        {/* Lobby Configuration */}
        <div className="bg-[#0B0F16]/88 border border-white/15 p-4 clip-tac flex flex-col gap-3.5">
          {/* Map */}
          <div>
            <div className="text-[10px] font-mono-num tracking-widest text-slate-400 uppercase mb-1.5">
              Deployment Sector
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {MAP_LIST.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={selectedMap === m.id}
                  onMouseEnter={onHoverCue}
                  onClick={() => onSelectMap(m.id)}
                  className={`py-2 px-2 text-xs font-display font-bold tracking-wider uppercase border cursor-pointer transition-colors ${
                    selectedMap === m.id
                      ? 'bg-cyan-500/22 border-cyan-400 text-white'
                      : 'bg-slate-900/70 border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  {m.name}
                </button>
              ))}
            </div>
          </div>

          {/* Mode */}
          <div>
            <div className="flex items-baseline justify-between gap-2 mb-1.5">
              <span className="text-[10px] font-mono-num tracking-widest text-slate-400 uppercase">
                Operation Mode
              </span>
              <span className="text-[10px] font-mono-num text-amber-300/90">
                {currentMode.desc}
              </span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={selectedMode === m.id}
                  onMouseEnter={onHoverCue}
                  onClick={() => onSelectMode(m.id)}
                  className={`py-2 px-1.5 text-[11px] font-display font-bold tracking-wide uppercase border cursor-pointer transition-colors whitespace-nowrap ${
                    selectedMode === m.id
                      ? 'bg-amber-500/22 border-amber-400 text-amber-300'
                      : 'bg-slate-900/70 border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* Difficulty & Loadout */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-1">
              {DIFFS.map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={selectedDifficulty === d}
                  onMouseEnter={onHoverCue}
                  onClick={() => onSelectDifficulty(d)}
                  className={`px-2 py-1 text-[10px] font-mono-num uppercase border cursor-pointer transition-colors ${
                    selectedDifficulty === d
                      ? 'bg-white text-slate-950 border-white font-bold'
                      : 'bg-slate-900/60 text-slate-400 border-white/10 hover:text-white'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>

            <button
              type="button"
              onMouseEnter={onHoverCue}
              onClick={onOpenGunsmith}
              className="flex items-center gap-1.5 text-[11px] font-mono-num text-cyan-300 hover:text-cyan-200 cursor-pointer whitespace-nowrap"
            >
              <Shield className="w-3.5 h-3.5" />
              {primaryDef.code} {primaryDef.name}
            </button>
          </div>

          {/* Primary Deploy CTA */}
          <button
            type="button"
            data-start="true"
            onMouseEnter={onHoverCue}
            onClick={onDeploy}
            className="w-full py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-2xl font-bold tracking-[0.12em] uppercase flex items-center justify-center gap-2 transition-colors cursor-pointer clip-tac-sm"
          >
            <Play className="w-5 h-5 fill-current" />
            Deploy
          </button>
        </div>
      </div>

      {/* Normal-flow bottom keybind strip so it never overlaps the lobby panel */}
      <footer className="relative z-10 hidden sm:flex px-7 pb-4 pt-1 justify-end pointer-events-none">
        <div className="text-[11px] font-mono-num text-slate-300/90 tracking-wide bg-[#090C11]/72 px-3 py-1 border border-white/10 max-w-full overflow-x-auto whitespace-nowrap">
          {kb('moveForward')}{kb('moveLeft')}{kb('moveBackward')}{kb('moveRight')} Move · LMB Fire · RMB ADS · {kb('toggleCamera')} FPP/TPP · {kb('toggleBodycam')} Bodycam · {kb('leanLeft')}/{kb('leanRight')} Lean · {kb('crouch')} Slide · Esc Pause
        </div>
      </footer>
    </div>
  );
}
