'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { MAPS } from '../game/data/maps';
import { CAMOS, PRIMARY_WEAPON_IDS, WEAPONS, getXpForRank } from '../game/data/weapons';
import { SavedProfile } from '../game/types';

interface BarracksModalProps {
  visible: boolean;
  profile: SavedProfile;
  onUpdateCallsign: (callsign: string) => void;
  onResetCareer: () => void;
  onPrestige?: () => void;
  onOpenReplay?: () => void;
  onClose: () => void;
}

const MEDAL_LABELS: Record<string, string> = {
  VANGUARD_5: 'Vanguard (5 Streak)',
  UNSTOPPABLE_10: 'Unstoppable (10)',
  DEADEYE: 'Deadeye (5 HS)',
  UNTOUCHED: 'Untouched (Flawless)',
  BREACH_ACE: 'Breach Ace (S&D Win)',
  ESCALATION_MASTER: 'Escalation Master',
};

export function BarracksModal({
  visible,
  profile,
  onUpdateCallsign,
  onResetCareer,
  onPrestige,
  onOpenReplay,
  onClose,
}: BarracksModalProps) {
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (!visible) {
      setConfirmReset(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, onClose]);

  if (!visible) return null;

  const { career } = profile;
  const kd =
    career.totalDeaths > 0
      ? (career.totalKills / career.totalDeaths).toFixed(2)
      : career.totalKills.toFixed(2);
  const isMaxRank = career.rank >= 55;
  const rankBase = getXpForRank(career.rank);
  const nextRankXp = getXpForRank(Math.min(55, career.rank + 1));
  const xpPct = isMaxRank
    ? 100
    : nextRankXp > rankBase
      ? Math.max(0, Math.min(100, ((career.xp - rankBase) / (nextRankXp - rankBase)) * 100))
      : 100;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="barracks-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
    >
      <div className="w-[min(780px,95vw)] bg-[#0A0E14] border border-white/15 clip-tac overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/12">
          <h2
            id="barracks-dialog-title"
            className="font-display text-3xl font-bold tracking-wider text-white uppercase"
          >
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
              <label
                htmlFor="barracks-callsign"
                className="text-[11px] font-mono-num text-slate-400 uppercase"
              >
                Callsign
              </label>
              <input
                id="barracks-callsign"
                type="text"
                maxLength={18}
                value={profile.callsign}
                onChange={(e) => onUpdateCallsign(e.target.value.toUpperCase())}
                onBlur={(e) => {
                  const trimmed = e.target.value.trim().toUpperCase();
                  if (!trimmed) {
                    onUpdateCallsign('OPERATOR');
                  } else if (trimmed !== profile.callsign) {
                    onUpdateCallsign(trimmed);
                  }
                }}
                className="bg-slate-900 border border-white/15 px-3 py-1.5 font-display text-2xl font-bold tracking-wider text-white focus:outline-none focus:border-amber-400 w-56"
              />
            </div>

            <div className="flex-1 sm:max-w-xs">
              <div className="flex items-baseline justify-between mb-1">
                <span className="font-display text-2xl font-bold text-amber-400">
                  {(career.prestige ?? 0) > 0 ? `P${career.prestige} · ` : ''}
                  {isMaxRank ? 'MAX RANK 55' : `RANK ${career.rank}`}
                </span>
                <span className="font-mono-num text-xs text-slate-400">
                  {isMaxRank ? `${career.xp.toLocaleString()} XP` : `${career.xp.toLocaleString()} / ${nextRankXp.toLocaleString()} XP`}
                </span>
              </div>
              <div className="h-2 bg-slate-800 overflow-hidden">
                <div className="h-full bg-amber-400 transition-all duration-300" style={{ width: `${xpPct}%` }} />
              </div>
              <div className="flex items-center justify-end gap-2 mt-2">
                {onOpenReplay && (
                  <button
                    type="button"
                    onClick={onOpenReplay}
                    className="px-2.5 py-1 text-[10px] font-mono-num uppercase border border-cyan-500/50 text-cyan-300 hover:bg-cyan-950/60 cursor-pointer"
                  >
                    Replay Theater
                  </button>
                )}
                {onPrestige && career.rank >= 10 && (
                  <button
                    type="button"
                    onClick={onPrestige}
                    className="px-2.5 py-1 text-[10px] font-mono-num uppercase border border-amber-400/60 text-amber-300 hover:bg-amber-950/60 cursor-pointer"
                  >
                    Prestige +1
                  </button>
                )}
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

          {/* Weapon Mastery with next camo milestone progress bar */}
          <div>
            <div className="text-xs font-mono-num tracking-widest text-slate-400 uppercase mb-2.5">
              Weapon Mastery Kills
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {PRIMARY_WEAPON_IDS.map((wid) => {
                const w = WEAPONS[wid];
                const kills = career.weaponKills[wid] ?? 0;
                const camoList = Object.values(CAMOS);
                const nextCamo = camoList.find((c) => kills < c.unlockKills);
                const goal = nextCamo ? nextCamo.unlockKills : camoList[camoList.length - 1]?.unlockKills ?? 1;
                const pct = Math.max(0, Math.min(100, (kills / Math.max(1, goal)) * 100));
                return (
                  <div
                    key={wid}
                    className="flex flex-col gap-1.5 bg-slate-900/50 border border-white/8 px-3.5 py-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="font-mono-num text-[11px] text-amber-400 mr-2">
                          {w.code}
                        </span>
                        <span className="font-display text-lg font-bold text-white">{w.name}</span>
                        {(career.weaponMasteryStars?.[wid] ?? 0) > 0 && (
                          <span className="ml-2 text-amber-400 text-xs">
                            {'★'.repeat(career.weaponMasteryStars?.[wid] ?? 0)}
                          </span>
                        )}
                      </div>
                      <span className="font-mono-num text-sm text-cyan-300 font-semibold">
                        {kills}{nextCamo ? ` / ${nextCamo.unlockKills}` : ''}
                      </span>
                    </div>
                    <div className="h-1 bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full ${nextCamo ? 'bg-amber-400' : 'bg-cyan-400'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-mono-num text-slate-400">
                      <span>{nextCamo ? `Next: ${nextCamo.name}` : 'All Camos Unlocked'}</span>
                      {career.weaponStats?.[wid]?.shots ? (
                        <span className="text-cyan-300/90">
                          {Math.round(((career.weaponStats[wid]?.hits ?? 0) / Math.max(1, career.weaponStats[wid]!.shots)) * 100)}% ACC
                          {' · '}
                          {Math.round(((career.weaponStats[wid]?.headshots ?? 0) / Math.max(1, career.weaponStats[wid]!.hits || 1)) * 100)}% HS
                        </span>
                      ) : null}
                    </div>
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
                  const pct = Math.max(
                    0,
                    Math.min(100, Math.round((ch.progress / Math.max(1, ch.goal)) * 100))
                  );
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

          {/* Daily Tactical Contracts (UTC-seeded, schema v6) */}
          {career.dailyContracts && career.dailyContracts.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-2.5">
                <div className="text-xs font-mono-num tracking-widest text-amber-400 uppercase">
                  Daily Tactical Contracts
                </div>
                <div className="text-[10px] font-mono-num text-slate-400">
                  {career.dailyContracts[0]?.dateUtc} UTC
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {career.dailyContracts.map((dc) => {
                  const pct = Math.max(0, Math.min(100, Math.round((dc.progress / Math.max(1, dc.goal)) * 100)));
                  return (
                    <div
                      key={dc.id}
                      className={`p-3 border ${
                        dc.completed
                          ? 'bg-emerald-950/30 border-emerald-500/45'
                          : 'bg-slate-900/55 border-amber-500/25'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className={dc.completed ? 'text-emerald-300 font-semibold' : 'text-white'}>
                          {dc.label}
                        </span>
                        <span className="font-mono-num text-[10px] text-amber-300">+{dc.xpReward}</span>
                      </div>
                      <div className="h-1 bg-slate-800 overflow-hidden mb-1">
                        <div
                          className={dc.completed ? 'h-full bg-emerald-400' : 'h-full bg-amber-400'}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="text-[10px] font-mono-num text-slate-400 text-right">
                        {dc.progress} / {dc.goal} {dc.completed ? '· DONE' : ''}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Mode Performance Breakdown (schema v6) */}
          {career.modeStats && Object.keys(career.modeStats).length > 0 && (
            <div>
              <div className="text-xs font-mono-num tracking-widest text-slate-400 uppercase mb-2.5">
                Mode Records
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {Object.entries(career.modeStats).map(([modeId, st]) =>
                  st ? (
                    <div key={modeId} className="bg-slate-900/50 border border-white/10 px-3 py-2">
                      <div className="text-[10px] font-mono-num text-cyan-300 uppercase">{modeId}</div>
                      <div className="text-sm font-mono-num text-white font-semibold">
                        {st.wins}W / {st.matches}M
                      </div>
                      <div className="text-[10px] font-mono-num text-slate-400">{st.kills} KILLS</div>
                    </div>
                  ) : null
                )}
              </div>
            </div>
          )}

          {/* Survival Top Runs */}
          <div>
            <div className="text-xs font-mono-num tracking-widest text-slate-400 uppercase mb-2.5">
              Fracture Protocol Top Runs
            </div>
            {career.survivalHighScores && career.survivalHighScores.length > 0 ? (
              <div className="flex flex-col gap-1.5">
                {career.survivalHighScores.map((run, idx) => (
                  <div
                    key={`${run.mapId}-${run.dateIso}-${idx}`}
                    className="flex items-center justify-between bg-slate-900/50 border border-white/8 px-3.5 py-1.5 text-xs font-mono-num"
                  >
                    <span className="text-slate-300 uppercase">
                      #{idx + 1} · {MAPS[run.mapId]?.name ?? run.mapId.replace(/_/g, ' ').toUpperCase()}
                    </span>
                    <span className="text-amber-400">WAVE {run.wave}</span>
                    <span className="text-cyan-300">{run.kills} KILLS</span>
                    <span className="text-slate-500">{run.dateIso}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="bg-slate-900/40 border border-white/8 px-4 py-3 text-xs font-mono-num text-slate-400">
                No Fracture Protocol runs recorded yet. Deploy in Fracture mode to set a record.
              </div>
            )}
          </div>

          {/* Per-Map Win Rates & Earned Medals */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="text-xs font-mono-num tracking-widest text-slate-400 uppercase mb-2">
                Sector Win Rates
              </div>
              <div className="flex flex-col gap-1.5">
                {(['drydock', 'relay', 'iron_crossing', 'breakwater'] as const).map((mid) => {
                  const st = career.mapStats?.[mid] ?? { matches: 0, wins: 0 };
                  const pct = st.matches > 0 ? Math.round((st.wins / st.matches) * 100) : 0;
                  return (
                    <div
                      key={mid}
                      className="flex items-center justify-between bg-slate-900/50 border border-white/8 px-3 py-1.5 text-xs font-mono-num"
                    >
                      <span className="text-slate-200 uppercase">{MAPS[mid]?.name ?? mid}</span>
                      <span className="text-cyan-300">
                        {st.wins}W / {st.matches}M ({pct}%)
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="text-xs font-mono-num tracking-widest text-slate-400 uppercase mb-2">
                Commendation Medals
              </div>
              {career.medals && career.medals.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {career.medals.map((m) => (
                    <span
                      key={m}
                      className="px-2 py-1 bg-amber-500/15 border border-amber-400/45 text-[10px] font-mono-num text-amber-300 uppercase"
                    >
                      {MEDAL_LABELS[m] ?? m}
                    </span>
                  ))}
                </div>
              ) : (
                <div className="bg-slate-900/40 border border-white/8 px-3 py-2 text-xs font-mono-num text-slate-500">
                  Earn medals through killstreaks, headshots, and mode victories.
                </div>
              )}
            </div>
          </div>

          {/* Firing Range Best Scores */}
          {career.rangeBestScores && career.rangeBestScores.length > 0 && (
            <div>
              <div className="text-xs font-mono-num tracking-widest text-slate-400 uppercase mb-2.5">
                Firing Range Records
              </div>
              <div className="flex flex-col gap-1.5">
                {career.rangeBestScores.map((rb, idx) => (
                  <div
                    key={`${rb.drillId}-${rb.dateIso}-${idx}`}
                    className="flex items-center justify-between bg-slate-900/50 border border-white/8 px-3.5 py-1.5 text-xs font-mono-num"
                  >
                    <span className="text-amber-400 uppercase">{rb.drillId}</span>
                    <span className="text-cyan-300 font-semibold">{rb.score} PTS</span>
                    <span className="text-slate-300">{rb.accuracyPct}% ACC</span>
                    <span className="text-slate-500">{rb.dateIso}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-4">
            <span className="text-[11px] font-mono-num text-slate-500">
              Resets XP, rank, and weapon stats only. Loadouts, callsign, and settings are kept.
            </span>
            <div className="flex items-center gap-2 shrink-0">
              {confirmReset && (
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-3 py-1.5 text-xs font-mono-num text-slate-300 border border-white/15 hover:text-white uppercase cursor-pointer"
                >
                  Cancel
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (confirmReset) {
                    setConfirmReset(false);
                    onResetCareer();
                  } else {
                    setConfirmReset(true);
                  }
                }}
                className={`px-4 py-1.5 text-xs font-mono-num border uppercase cursor-pointer ${
                  confirmReset
                    ? 'bg-red-600/85 border-red-300 text-white hover:bg-red-600'
                    : 'text-red-400 border-red-500/35 hover:bg-red-950/60'
                }`}
              >
                {confirmReset ? 'Confirm Reset' : 'Reset Career Stats'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
