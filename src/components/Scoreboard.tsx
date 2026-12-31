'use client';

import { ColorblindMode, EntityScoreEntry, GameMode } from '../game/types';

interface ScoreboardProps {
  visible: boolean;
  mode: GameMode;
  scoreHelio: number;
  scoreBrine: number;
  entries: EntityScoreEntry[];
  colorblindMode?: ColorblindMode;
}

const FACTION_TEXT_CLASS: Record<ColorblindMode, { helio: string; brine: string }> = {
  standard: { helio: 'text-cyan-400', brine: 'text-amber-400' },
  deuteranopia: { helio: 'text-sky-400', brine: 'text-orange-400' },
  protanopia: { helio: 'text-blue-400', brine: 'text-yellow-300' },
  tritanopia: { helio: 'text-teal-400', brine: 'text-rose-400' },
};

function formatKd(kills: number, deaths: number): string {
  if (deaths <= 0) return kills.toFixed(1);
  return (kills / deaths).toFixed(2);
}

export function Scoreboard({
  visible,
  mode,
  scoreHelio,
  scoreBrine,
  entries,
  colorblindMode = 'standard',
}: ScoreboardProps) {
  if (!visible) return null;

  const isSingleColumn = mode === 'SURVIVAL' || mode === 'RANGE';
  const showObjectives = mode === 'DOM' || mode === 'HP';
  const paletteClasses = FACTION_TEXT_CLASS[colorblindMode] ?? FACTION_TEXT_CLASS.standard;

  const helio = entries.filter((e) => e.faction === 'helio');
  const brine = entries.filter((e) => e.faction === 'brine');

  const gridTemplate = showObjectives
    ? 'grid-cols-[1fr_36px_36px_36px_46px_36px_40px_54px]'
    : 'grid-cols-[1fr_36px_36px_36px_46px_36px_54px]';

  const renderTeam = (title: string, accent: string, score: number, list: EntityScoreEntry[], showScore = true) => (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between border-b border-white/15 pb-1.5 mb-1">
        <span className={`font-display text-xl font-bold tracking-wider uppercase ${accent}`}>
          {title}
        </span>
        {showScore && (
          <span className="font-display text-2xl font-bold text-white font-mono-num">{score}</span>
        )}
      </div>
      <div className={`grid ${gridTemplate} text-[11px] font-mono-num text-slate-400 px-2 pb-1 gap-1`}>
        <span title="Operator Callsign" aria-label="Operator Callsign">OPERATOR</span>
        <span className="text-right" title="Eliminations (Kills)" aria-label="Eliminations">K</span>
        <span className="text-right" title="Deaths" aria-label="Deaths">D</span>
        <span className="text-right" title="Assists" aria-label="Assists">A</span>
        <span className="text-right" title="Kill / Death Ratio" aria-label="Kill to Death Ratio">K/D</span>
        <span className="text-right" title="Headshots" aria-label="Headshots">HS</span>
        {showObjectives && (
          <span
            className="text-right"
            title={mode === 'DOM' ? 'Zone Captures' : 'Hardpoint Captures'}
            aria-label={mode === 'DOM' ? 'Zone Captures' : 'Hardpoint Captures'}
          >
            {mode === 'DOM' ? 'CAP' : 'OBJ'}
          </span>
        )}
        <span className="text-right" title="Match Score (Points)" aria-label="Points">PTS</span>
      </div>
      {list.map((e) => (
        <div
          key={e.id}
          className={`grid ${gridTemplate} items-center px-2 py-1.5 text-sm border gap-1 ${
            e.isPlayer
              ? 'bg-amber-500/20 border-amber-400/50 text-white'
              : 'bg-slate-900/65 border-white/5 text-slate-200'
          }`}
        >
          <span className="font-semibold truncate flex items-center gap-1.5">
            <span className="truncate">{e.name}</span>
            {e.streak >= 2 && e.alive && (
              <span
                className="text-[10px] font-mono-num px-1 py-0.5 border border-amber-400/50 bg-amber-500/15 text-amber-300 shrink-0"
                title={`Active killstreak: ${e.streak}`}
              >
                {e.streak}x
              </span>
            )}
            {!e.alive && (
              <span className="text-[10px] text-slate-400 shrink-0" title="Killed In Action">
                KIA
              </span>
            )}
          </span>
          <span className="text-right font-mono-num">{e.kills}</span>
          <span className="text-right font-mono-num text-slate-400">{e.deaths}</span>
          <span className="text-right font-mono-num text-slate-300">{e.assists}</span>
          <span className="text-right font-mono-num text-slate-200">{formatKd(e.kills, e.deaths)}</span>
          <span className={`text-right font-mono-num ${paletteClasses.helio}`}>{e.headshots}</span>
          {showObjectives && (
            <span className="text-right font-mono-num text-emerald-300">{e.captures}</span>
          )}
          <span className={`text-right font-mono-num font-semibold ${paletteClasses.brine}`}>{e.score}</span>
        </div>
      ))}
    </div>
  );

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 pointer-events-none">
      <div className="w-[min(960px,95vw)] bg-[#0B0F16]/95 border border-white/15 p-6 clip-tac">
        <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-5">
          <h2 className="font-display text-2xl font-bold tracking-wider text-white uppercase">
            {mode === 'RANGE'
              ? 'Firing Range Telemetry'
              : mode === 'KC'
                ? 'Match Scoreboard · Kill Confirmed'
                : mode === 'SEARCH'
                  ? 'Match Scoreboard · Search & Destroy'
                  : mode === 'GUNGAME'
                    ? 'Match Scoreboard · Escalation'
                    : `Match Scoreboard · ${mode}`}
          </h2>
          <span className="text-xs font-mono-num text-slate-400">HOLD TAB</span>
        </div>
        <div className={`grid gap-6 ${isSingleColumn ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-2'}`}>
          {mode === 'RANGE' ? (
            renderTeam('Operator Session', paletteClasses.helio, scoreHelio, entries, false)
          ) : (
            <>
              {renderTeam('Helio-Forge Directorate', paletteClasses.helio, scoreHelio, helio)}
              {mode !== 'SURVIVAL' &&
                renderTeam('Brine-Cartel Vanguard', paletteClasses.brine, scoreBrine, brine)}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
