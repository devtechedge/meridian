'use client';

import { X } from 'lucide-react';
import { PRIMARY_WEAPON_IDS, WEAPONS, getXpForRank } from '../game/data/weapons';
import { SavedProfile } from '../game/types';

interface BarracksModalProps {
  visible: boolean;
  profile: SavedProfile;
  onUpdateCallsign: (callsign: string) => void;
  onResetCareer: () => void;
  onClose: () => void;
}

export function BarracksModal({
  visible,
  profile,
  onUpdateCallsign,
  onResetCareer,
  onClose,
}: BarracksModalProps) {
  if (!visible) return null;

  const { career } = profile;
  const kd = career.totalDeaths > 0 ? (career.totalKills / career.totalDeaths).toFixed(2) : career.totalKills.toFixed(2);
  const rankBase = getXpForRank(career.rank);
  const nextRankXp = getXpForRank(Math.min(55, career.rank + 1));
  const xpPct = nextRankXp > rankBase ? Math.min(100, ((career.xp - rankBase) / (nextRankXp - rankBase)) * 100) : 100;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-[min(780px,95vw)] bg-[#0A0E14] border border-white/15 clip-tac overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/12">
          <h2 className="font-display text-3xl font-bold tracking-wider text-white uppercase">
            Barracks
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Barracks"
            className="p-1.5 text-slate-400 hover:text-white border border-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 flex flex-col gap-6 max-h-[78vh] overflow-y-auto tac-scroll">
          {/* Operator Card */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
            <div className="flex flex-col gap-1.5">
              <label className="text-[11px] font-mono-num text-slate-400 uppercase">
                Callsign
              </label>
              <input
                type="text"
                maxLength={18}
                value={profile.callsign}
                onChange={(e) => onUpdateCallsign(e.target.value.toUpperCase())}
                className="bg-slate-900 border border-white/15 px-3 py-1.5 font-display text-2xl font-bold tracking-wider text-white focus:outline-none focus:border-amber-400 w-56"
              />
            </div>

            <div className="flex-1 sm:max-w-xs">
              <div className="flex items-baseline justify-between mb-1">
                <span className="font-display text-2xl font-bold text-amber-400">
                  RANK {career.rank}
                </span>
                <span className="font-mono-num text-xs text-slate-400">
                  {career.xp} / {nextRankXp} XP
                </span>
              </div>
              <div className="h-2 bg-slate-800 overflow-hidden">
                <div className="h-full bg-amber-400" style={{ width: `${xpPct}%` }} />
              </div>
            </div>
          </div>

          {/* Career Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Eliminations', val: career.totalKills },
              { label: 'K/D Ratio', val: kd },
              { label: 'Headshots', val: career.totalHeadshots },
              { label: 'Wins', val: career.wins },
              { label: 'Matches', val: career.matchesPlayed },
              { label: 'Deaths', val: career.totalDeaths },
              { label: 'Best Streak', val: career.longestKillstreak },
              { label: 'Highest Wave', val: career.highestWave },
            ].map((s) => (
              <div key={s.label} className="bg-slate-900/65 border border-white/10 p-3">
                <div className="text-[10px] font-mono-num tracking-widest text-slate-400 uppercase">
                  {s.label}
                </div>
                <div className="font-display text-3xl font-bold text-white font-mono-num leading-tight mt-0.5">
                  {s.val}
                </div>
              </div>
            ))}
          </div>

          {/* Weapon Mastery */}
          <div>
            <div className="text-xs font-mono-num tracking-widest text-slate-400 uppercase mb-2.5">
              Weapon Mastery Kills
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {PRIMARY_WEAPON_IDS.map((wid) => {
                const w = WEAPONS[wid];
                const kills = career.weaponKills[wid] ?? 0;
                return (
                  <div
                    key={wid}
                    className="flex items-center justify-between bg-slate-900/50 border border-white/8 px-3.5 py-2"
                  >
                    <div>
                      <span className="font-mono-num text-[11px] text-amber-400 mr-2">
                        {w.code}
                      </span>
                      <span className="font-display text-lg font-bold text-white">{w.name}</span>
                    </div>
                    <span className="font-mono-num text-sm text-cyan-300 font-semibold">
                      {kills}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Tactical Challenges */}
          {career.challenges && career.challenges.length > 0 && (
            <div>
              <div className="text-xs font-mono-num tracking-widest text-slate-400 uppercase mb-2.5">
                Tactical Challenges
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {career.challenges.map((ch) => {
                  const pct = Math.min(100, Math.round((ch.progress / Math.max(1, ch.goal)) * 100));
                  return (
                    <div
                      key={ch.id}
                      className={`p-3 border ${
                        ch.completed
                          ? 'bg-cyan-950/30 border-cyan-500/40'
                          : 'bg-slate-900/50 border-white/10'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className={ch.completed ? 'text-cyan-300 font-semibold' : 'text-slate-200'}>
                          {ch.label}
                        </span>
                        <span className="font-mono-num text-[10px] text-amber-400">
                          +{ch.xpReward} XP
                        </span>
                      </div>
                      <div className="h-1.5 bg-slate-800 overflow-hidden mb-1">
                        <div
                          className={ch.completed ? 'h-full bg-cyan-400' : 'h-full bg-amber-400'}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="text-[10px] font-mono-num text-slate-400 text-right">
                        {ch.progress} / {ch.goal} {ch.completed ? '· COMPLETE' : ''}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Survival Top Runs */}
          {career.survivalHighScores && career.survivalHighScores.length > 0 && (
            <div>
              <div className="text-xs font-mono-num tracking-widest text-slate-400 uppercase mb-2.5">
                Fracture Protocol Top Runs
              </div>
              <div className="flex flex-col gap-1.5">
                {career.survivalHighScores.map((run, idx) => (
                  <div
                    key={`${run.mapId}-${run.dateIso}-${idx}`}
                    className="flex items-center justify-between bg-slate-900/50 border border-white/8 px-3.5 py-1.5 text-xs font-mono-num"
                  >
                    <span className="text-slate-300 uppercase">
                      #{idx + 1} · {run.mapId.replace('_', ' ')}
                    </span>
                    <span className="text-amber-400">WAVE {run.wave}</span>
                    <span className="text-cyan-300">{run.kills} KILLS</span>
                    <span className="text-slate-500">{run.dateIso}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-4 border-t border-white/10 pt-4">
            <span className="text-[11px] font-mono-num text-slate-500">
              Resets XP, rank, and weapon stats only. Loadouts, callsign, and settings are kept.
            </span>
            <button
              type="button"
              onClick={onResetCareer}
              className="px-4 py-1.5 text-xs font-mono-num text-red-400 border border-red-500/35 hover:bg-red-950/60 uppercase cursor-pointer shrink-0"
            >
              Reset Career Stats
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
