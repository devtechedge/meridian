'use client';

import { Crosshair, Play, Settings, Shield, Sliders, Trophy } from 'lucide-react';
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
  { id: 'DOM', label: 'Domination', desc: 'Capture A, B, C beacons' },
  { id: 'HP', label: 'Hardpoint', desc: 'Rotating 45s zone' },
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
  const activeLoadout = profile.loadouts[profile.activeLoadoutIndex];
  const primaryDef = WEAPONS[activeLoadout.primaryWeapon];
  const currentMap = MAP_LIST.find((m) => m.id === selectedMap) ?? MAP_LIST[0];

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between">
      {/* Subtle directional dark scrim on left flank for sharp contrast */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(8,11,16,0.88) 0%, rgba(8,11,16,0.52) 42%, rgba(8,11,16,0.12) 100%)',
        }}
      />

      {/* Top Navigation Bar */}
      <header className="relative z-10 flex items-center justify-between gap-6 px-7 py-5 pointer-events-auto">
        <div className="font-display text-2xl font-bold tracking-[0.14em] text-white uppercase whitespace-nowrap shrink-0">
          Meridian
        </div>

        <nav className="flex items-center gap-6 text-sm font-display font-bold tracking-[0.12em] uppercase">
          <button
            type="button"
            onMouseEnter={onHoverCue}
            onClick={onDeploy}
            className="text-amber-400 border-b-2 border-amber-400 pb-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Play
          </button>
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
      <div className="relative z-10 px-7 pb-8 flex flex-col gap-6 max-w-[520px] pointer-events-auto">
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
            <div className="grid grid-cols-3 gap-1.5">
              {MAP_LIST.map((m) => (
                <button
                  key={m.id}
                  type="button"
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
            <div className="text-[10px] font-mono-num tracking-widest text-slate-400 uppercase mb-1.5">
              Operation Mode
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onMouseEnter={onHoverCue}
                  onClick={() => onSelectMode(m.id)}
                  className={`py-2 px-2 text-xs font-display font-bold tracking-wider uppercase border cursor-pointer transition-colors ${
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
          <div className="flex items-center justify-between gap-3 pt-0.5">
            <div className="flex items-center gap-1">
              {DIFFS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onSelectDifficulty(d)}
                  className={`px-2 py-1 text-[10px] font-mono-num uppercase border cursor-pointer ${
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

        <div className="fixed bottom-5 right-7 text-[11px] font-mono-num text-slate-300/90 tracking-wide whitespace-nowrap bg-[#090C11]/72 px-3 py-1 border border-white/10 pointer-events-none">
          WASD Move · LMB Fire · RMB ADS · V FPP/TPP · B Bodycam · Q/E Lean · C Slide · Esc Pause
        </div>
      </div>
    </div>
  );
}
