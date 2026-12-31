'use client';

import { useEffect, useState } from 'react';
import { Download, Pause, Play, Upload, X } from 'lucide-react';
import {
  FullMatchReplay,
  ReplayCameraMode,
  parseReplayJson,
  sampleReplayFrame,
  serializeReplayJson,
} from '../game/core/ReplayTheater';

interface ReplayModalProps {
  visible: boolean;
  replay: FullMatchReplay | null;
  onImportReplay: (replay: FullMatchReplay) => void;
  onClose: () => void;
}

const SPEEDS = [0.25, 0.5, 1, 2, 4] as const;
const CAMS: Array<{ id: ReplayCameraMode; label: string }> = [
  { id: 'follow', label: 'Follow' },
  { id: 'freecam', label: 'Free-Cam' },
  { id: 'caster', label: 'Top-Down' },
];

export function ReplayModal({
  visible,
  replay,
  onImportReplay,
  onClose,
}: ReplayModalProps) {
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(1);
  const [camMode, setCamMode] = useState<ReplayCameraMode>('follow');
  const [timeSec, setTimeSec] = useState(0);
  const [importError, setImportError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) {
      setPlaying(false);
      setImportError(null);
      return;
    }
    setTimeSec(0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.code === 'Space') {
        e.preventDefault();
        setPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, onClose]);

  useEffect(() => {
    if (!visible || !playing || !replay) return;
    const dur = Math.max(0.1, replay.durationSec);
    const id = window.setInterval(() => {
      setTimeSec((prev) => {
        const next = prev + 0.08 * speed;
        if (next >= dur) {
          setPlaying(false);
          return dur;
        }
        return next;
      });
    }, 80);
    return () => window.clearInterval(id);
  }, [visible, playing, speed, replay]);

  if (!visible) return null;

  const duration = replay ? Math.max(0.1, replay.durationSec) : 1;
  const frame = replay ? sampleReplayFrame(replay, timeSec) : null;

  const handleExport = () => {
    if (!replay) return;
    const blob = new Blob([serializeReplayJson(replay)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `meridian-replay-${replay.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseReplayJson(String(reader.result ?? ''));
      if (!parsed) {
        setImportError('Invalid or corrupted replay JSON file.');
        return;
      }
      setImportError(null);
      setTimeSec(0);
      setPlaying(false);
      onImportReplay(parsed);
    };
    reader.readAsText(file);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="replay-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 backdrop-blur-sm p-4"
    >
      <div className="w-[min(860px,95vw)] bg-[#0A0E14] border border-white/15 clip-tac overflow-hidden flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/12">
          <div>
            <h2 id="replay-dialog-title" className="font-display text-2xl font-bold tracking-wider text-white uppercase">
              Replay Theater
            </h2>
            {replay && (
              <div className="text-[11px] font-mono-num text-cyan-300 uppercase">
                {replay.mapId} · {replay.mode} · {replay.playerKills}K / {replay.playerDeaths}D · {replay.frames.length} keyframes
              </div>
            )}
          </div>
          <button
            type="button"
            aria-label="Close Replay Theater"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white border border-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 flex flex-col gap-4">
          {!replay ? (
            <div className="h-56 flex flex-col items-center justify-center bg-slate-950/80 border border-white/10 text-sm font-mono-num text-slate-400 gap-3">
              <span>No match replay recorded yet. Play a match or import a replay JSON file.</span>
            </div>
          ) : (
            <>
              {/* Tactical Top-Down / Follow SVG Playback Viewport */}
              <div className="relative bg-slate-950 border border-cyan-500/30 h-64 overflow-hidden flex items-center justify-center">
                <svg viewBox="-40 -42 80 84" className="w-full h-full">
                  <rect x="-34" y="-38" width="68" height="76" fill="#0d141d" stroke="#334155" strokeWidth="0.6" />
                  <line x1="-34" y1="0" x2="34" y2="0" stroke="rgba(148,163,184,0.16)" strokeWidth="0.4" />
                  <line x1="0" y1="-38" x2="0" y2="38" stroke="rgba(148,163,184,0.16)" strokeWidth="0.4" />
                  {frame?.shots.map((s, idx) => (
                    <g key={idx}>
                      <line
                        x1={s.ox}
                        y1={s.oz}
                        x2={s.tx}
                        y2={s.tz}
                        stroke={s.killed ? '#ef4444' : s.hitZone === 'head' ? '#22d3ee' : '#fbbf24'}
                        strokeWidth={s.killed ? '0.75' : '0.45'}
                        opacity="0.9"
                      />
                      <circle
                        cx={s.tx}
                        cy={s.tz}
                        r={s.killed ? 1.4 : 0.75}
                        fill="none"
                        stroke={s.killed ? '#ef4444' : '#fde047'}
                        strokeWidth="0.35"
                        opacity="0.85"
                      />
                    </g>
                  ))}
                  {frame?.entities.map((e) =>
                    e.alive ? (
                      <g key={e.id} transform={`translate(${e.x}, ${e.z})`}>
                        <circle
                          r={e.id === 'player' ? 1.8 : 1.35}
                          fill={e.id === 'player' ? '#f59e0b' : e.faction === 'helio' ? '#22d3ee' : '#ef4444'}
                          stroke={camMode === 'follow' && e.id === 'player' ? '#ffffff' : 'none'}
                          strokeWidth="0.5"
                        />
                        <line
                          x1={0}
                          y1={0}
                          x2={-Math.sin(e.yaw) * 3.1}
                          y2={-Math.cos(e.yaw) * 3.1}
                          stroke={e.faction === 'helio' ? '#67e8f9' : '#fca5a5'}
                          strokeWidth="0.4"
                        />
                      </g>
                    ) : null
                  )}
                </svg>
                <div className="absolute top-2.5 left-3 bg-black/75 border border-white/15 px-2 py-0.5 text-[10px] font-mono-num text-cyan-300 uppercase">
                  Cam: {camMode} · {speed}x
                </div>
                <div className="absolute top-2.5 right-3 bg-black/75 border border-white/15 px-2 py-0.5 text-[10px] font-mono-num text-amber-300">
                  {timeSec.toFixed(1)}s / {duration.toFixed(1)}s
                </div>
              </div>

              {/* Timeline Scrubber with Kill Chapters */}
              <div className="flex flex-col gap-1.5">
                <div className="relative h-5 flex items-center">
                  <input
                    type="range"
                    aria-label="Replay timeline scrubber"
                    min={0}
                    max={duration}
                    step={0.1}
                    value={Math.min(duration, timeSec)}
                    onChange={(e) => setTimeSec(Number(e.target.value))}
                    className="w-full accent-amber-400 cursor-pointer"
                  />
                  {replay.chapters.map((ch, i) => (
                    <button
                      key={`${ch.t}-${i}`}
                      type="button"
                      title={`${ch.killerName} → ${ch.victimName}${ch.isHeadshot ? ' (HS)' : ''}`}
                      onClick={() => setTimeSec(Math.max(0, ch.t - 0.5))}
                      style={{ left: `${Math.max(0, Math.min(100, (ch.t / duration) * 100))}%` }}
                      className={`absolute top-0 -translate-x-1/2 w-2 h-2 rotate-45 cursor-pointer ${
                        ch.isHeadshot ? 'bg-amber-400' : 'bg-red-500'
                      }`}
                    />
                  ))}
                </div>

                {/* Controls */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPlaying((p) => !p)}
                      className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm uppercase flex items-center gap-1.5 cursor-pointer"
                    >
                      {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                      {playing ? 'Pause' : 'Play'}
                    </button>
                    <div className="flex items-center gap-1">
                      {SPEEDS.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setSpeed(s)}
                          className={`px-2 py-1 text-[11px] font-mono-num border cursor-pointer ${
                            speed === s
                              ? 'bg-cyan-500 text-slate-950 border-cyan-200 font-bold'
                              : 'bg-slate-900 text-slate-300 border-white/10'
                          }`}
                        >
                          {s}x
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-1">
                    {CAMS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setCamMode(c.id)}
                        className={`px-2.5 py-1 text-[11px] font-mono-num uppercase border cursor-pointer ${
                          camMode === c.id
                            ? 'bg-white text-slate-950 border-white font-bold'
                            : 'bg-slate-900 text-slate-300 border-white/10'
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}

          {importError && (
            <div className="text-xs font-mono-num text-red-400 bg-red-950/40 border border-red-500/40 px-3 py-1.5">
              {importError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-white/10 pt-3">
            <label className="px-3 py-1.5 text-xs font-mono-num uppercase border border-white/15 text-slate-200 hover:border-cyan-400/70 flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Import JSON
              <input
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => handleImportFile(e.target.files?.[0])}
              />
            </label>
            {replay && (
              <button
                type="button"
                onClick={handleExport}
                className="px-3 py-1.5 text-xs font-mono-num uppercase border border-cyan-500/45 text-cyan-300 hover:bg-cyan-950/60 flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export JSON
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
