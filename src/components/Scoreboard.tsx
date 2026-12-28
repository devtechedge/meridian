'use client';

import { EntityScoreEntry, GameMode } from '../game/types';

interface ScoreboardProps {
  visible: boolean;
  mode: GameMode;
  scoreHelio: number;
  scoreBrine: number;
  entries: EntityScoreEntry[];
}

export function Scoreboard({ visible, mode, scoreHelio, scoreBrine, entries }: ScoreboardProps) {
  if (!visible) return null;

  const helio = entries.filter((e) => e.faction === 'helio');
  const brine = entries.filter((e) => e.faction === 'brine');

  const renderTeam = (title: string, accent: string, score: number, list: EntityScoreEntry[]) => (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between border-b border-white/15 pb-1.5 mb-1">
        <span className={`font-display text-xl font-bold tracking-wider uppercase ${accent}`}>
          {title}
        </span>
        <span className="font-display text-2xl font-bold text-white font-mono-num">{score}</span>
      </div>
      <div className="grid grid-cols-[1fr_48px_48px_48px_56px] text-[11px] font-mono-num text-slate-400 px-2 pb-1">
        <span>OPERATOR</span>
        <span className="text-right">K</span>
        <span className="text-right">D</span>
        <span className="text-right">HS</span>
        <span className="text-right">PTS</span>
      </div>
      {list.map((e) => (
        <div
          key={e.id}
          className={`grid grid-cols-[1fr_48px_48px_48px_56px] items-center px-2 py-1.5 text-sm border ${
            e.isPlayer
              ? 'bg-amber-500/20 border-amber-400/50 text-white'
              : 'bg-slate-900/65 border-white/5 text-slate-200'
          }`}
        >
          <span className="font-semibold truncate">
            {e.name} {!e.alive ? <span className="text-[10px] text-red-400 ml-1">KIA</span> : null}
          </span>
          <span className="text-right font-mono-num">{e.kills}</span>
          <span className="text-right font-mono-num text-slate-400">{e.deaths}</span>
          <span className="text-right font-mono-num text-cyan-300">{e.headshots}</span>
          <span className="text-right font-mono-num font-semibold text-amber-300">{e.score}</span>
        </div>
      ))}
    </div>
  );

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 pointer-events-none">
      <div className="w-[min(860px,94vw)] bg-[#0B0F16]/95 border border-white/15 p-6 clip-tac">
        <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-5">
          <h2 className="font-display text-2xl font-bold tracking-wider text-white uppercase">
            Match Scoreboard · {mode}
          </h2>
          <span className="text-xs font-mono-num text-slate-400">HOLD TAB</span>
        </div>
        <div className={`grid gap-6 ${mode === 'SURVIVAL' ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'}`}>
          {renderTeam('Helio-Forge Directorate', 'text-cyan-300', scoreHelio, helio)}
          {mode !== 'SURVIVAL' &&
            renderTeam('Brine-Cartel Vanguard', 'text-red-400', scoreBrine, brine)}
        </div>
      </div>
    </div>
  );
}
