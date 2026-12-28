'use client';

import { MAPS } from '../game/data/maps';
import { getXpForRank } from '../game/data/weapons';
import { MatchSummaryData } from '../game/types';

interface MatchSummaryProps {
  summary: MatchSummaryData;
  onRematch: () => void;
  onNextMap: () => void;
  onReturnMenu: () => void;
}

export function MatchSummary({ summary, onRematch, onNextMap, onReturnMenu }: MatchSummaryProps) {
  const rankBase = getXpForRank(summary.newRank);
  const nextRankXp = getXpForRank(Math.min(55, summary.newRank + 1));
  const xpPct =
    nextRankXp > rankBase
      ? Math.min(100, ((summary.newXp - rankBase) / (nextRankXp - rankBase)) * 100)
      : 100;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4">
      <div className="w-[min(860px,95vw)] bg-[#0A0E14] border border-white/15 p-7 clip-tac flex flex-col gap-6 max-h-[92vh] overflow-y-auto tac-scroll">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between border-b border-white/12 pb-4 gap-3">
          <div>
            <div className="text-xs font-mono-num tracking-widest text-slate-400 uppercase">
              {MAPS[summary.mapId].name} · {summary.mode}
            </div>
            <h2
              className={`font-display text-5xl font-bold tracking-wider uppercase leading-none mt-1 ${
                summary.victory ? 'text-amber-400' : 'text-red-400'
              }`}
            >
              {summary.victory ? 'Victory' : 'Defeat'}
            </h2>
          </div>

          {summary.mode === 'SURVIVAL' ? (
            <div className="text-right">
              <div className="text-[11px] font-mono-num text-slate-400 uppercase">Wave Reached</div>
              <div className="font-display text-4xl font-bold text-cyan-300 font-mono-num leading-none">
                {summary.waveReached}
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-4 font-display text-4xl font-bold font-mono-num">
              <span className="text-cyan-300">{summary.scoreHelio}</span>
              <span className="text-slate-600 text-2xl">—</span>
              <span className="text-red-400">{summary.scoreBrine}</span>
            </div>
          )}
        </div>

        {/* Metrics strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-slate-900/70 border border-white/10 p-3">
            <div className="text-[10px] font-mono-num text-slate-400 uppercase">Eliminations</div>
            <div className="font-display text-3xl font-bold text-white font-mono-num">
              {summary.playerKills}
            </div>
          </div>
          <div className="bg-slate-900/70 border border-white/10 p-3">
            <div className="text-[10px] font-mono-num text-slate-400 uppercase">Deaths</div>
            <div className="font-display text-3xl font-bold text-slate-300 font-mono-num">
              {summary.playerDeaths}
            </div>
          </div>
          <div className="bg-slate-900/70 border border-white/10 p-3">
            <div className="text-[10px] font-mono-num text-slate-400 uppercase">Headshots</div>
            <div className="font-display text-3xl font-bold text-cyan-300 font-mono-num">
              {summary.playerHeadshots}
            </div>
          </div>
          <div className="bg-slate-900/70 border border-white/10 p-3">
            <div className="text-[10px] font-mono-num text-slate-400 uppercase">Match MVP</div>
            <div className="font-display text-xl font-bold text-amber-400 truncate mt-1">
              {summary.mvpName}
            </div>
            <div className="text-[11px] font-mono-num text-slate-400">
              {summary.mvpKills} K · {summary.mvpScore} PTS
            </div>
          </div>
        </div>

        {/* XP Progress */}
        <div className="bg-slate-900/55 border border-white/10 p-4 flex flex-col gap-2">
          <div className="flex items-baseline justify-between">
            <span className="font-display text-xl font-bold text-white uppercase">
              Rank {summary.newRank}
              {summary.newRank > summary.previousRank && (
                <span className="ml-2 text-amber-400 text-sm">RANK UP</span>
              )}
            </span>
            <span className="font-mono-num text-sm text-cyan-300 font-semibold">
              +{summary.xpEarned} XP
            </span>
          </div>
          <div className="h-2 bg-slate-800 overflow-hidden">
            <div className="h-full bg-amber-400" style={{ width: `${xpPct}%` }} />
          </div>
        </div>

        {/* Camo Unlocks */}
        {summary.newCamosUnlocked.length > 0 && (
          <div className="bg-amber-500/12 border border-amber-400/40 px-4 py-3">
            <div className="text-[11px] font-mono-num text-amber-400 uppercase mb-1">
              New Camos Unlocked
            </div>
            <div className="text-sm text-white font-semibold">
              {summary.newCamosUnlocked.join(' · ')}
            </div>
          </div>
        )}

        {/* Actions */}
        <div className="flex flex-wrap gap-3 pt-1">
          <button
            type="button"
            data-start="true"
            onClick={onRematch}
            className="flex-1 min-w-[160px] py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-xl font-bold tracking-wider uppercase cursor-pointer clip-tac-sm"
          >
            Rematch
          </button>
          <button
            type="button"
            onClick={onNextMap}
            className="flex-1 min-w-[160px] py-3 bg-slate-800 hover:bg-slate-700 text-white border border-white/15 font-display text-xl font-bold tracking-wider uppercase cursor-pointer"
          >
            Next Map
          </button>
          <button
            type="button"
            onClick={onReturnMenu}
            className="px-6 py-3 bg-transparent hover:bg-white/5 text-slate-300 border border-white/15 font-display text-xl font-bold tracking-wider uppercase cursor-pointer"
          >
            Menu
          </button>
        </div>
      </div>
    </div>
  );
}
