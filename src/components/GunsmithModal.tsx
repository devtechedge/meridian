'use client';

import { useEffect, useMemo, useState } from 'react';
import { Lock, Target, X } from 'lucide-react';
import {
  BARREL_ATTACHMENTS,
  CAMOS,
  MAGAZINE_ATTACHMENTS,
  MUZZLE_ATTACHMENTS,
  OPTIC_ATTACHMENTS,
  PERKS,
  PRIMARY_WEAPON_IDS,
  UNDERBARREL_ATTACHMENTS,
  WEAPONS,
  computeWeaponStats,
  isCamoUnlocked,
} from '../game/data/weapons';
import {
  computeWeaponComparisonDelta,
  sampleFalloffCurve,
} from '../game/combat/WeaponSystem';
import { estimateBallisticDropMeters } from '../game/sim/BallisticsEngine';
import { decodeBlueprintCode, encodeBlueprintCode } from '../game/data/blueprints';
import {
  AttachmentSelection,
  CamoId,
  LoadoutSlot,
  PerkId,
  ReticleShape,
  TacticalId,
  WeaponId,
} from '../game/types';
import { GunsmithPreview } from './GunsmithPreview';

interface GunsmithModalProps {
  visible: boolean;
  loadouts: [LoadoutSlot, LoadoutSlot, LoadoutSlot];
  activeIndex: number;
  weaponKills: Partial<Record<WeaponId, number>>;
  onSelectSlot: (index: number) => void;
  onUpdateLoadout: (index: number, next: LoadoutSlot) => void;
  onOpenRange: () => void;
  onClose: () => void;
}

type GunsmithTab = 'weapons' | 'attachments' | 'camo' | 'perks';

const BASE_ATTACHMENTS: AttachmentSelection = {
  optic: 'iron',
  muzzle: 'standard',
  barrel: 'standard',
  underbarrel: 'none',
  magazine: 'standard',
};

export function GunsmithModal({
  visible,
  loadouts,
  activeIndex,
  weaponKills,
  onSelectSlot,
  onUpdateLoadout,
  onOpenRange,
  onClose,
}: GunsmithModalProps) {
  const [tab, setTab] = useState<GunsmithTab>('attachments');
  const [blueprintInput, setBlueprintInput] = useState('');
  const [blueprintStatus, setBlueprintStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, onClose]);

  const safeIndex = Math.max(0, Math.min(loadouts.length - 1, activeIndex));
  const slot = loadouts[safeIndex] ?? loadouts[0];
  const weaponDef = WEAPONS[slot.primaryWeapon] ?? WEAPONS.ar41_vexor;
  const hasRapidRig = slot.perks.includes('rapid_rig');

  const computed = useMemo(() => {
    const stats = computeWeaponStats(slot.primaryWeapon, slot.attachments, hasRapidRig);
    const baseStats = computeWeaponStats(slot.primaryWeapon, BASE_ATTACHMENTS);
    const cmp = computeWeaponComparisonDelta(weaponDef, slot.attachments, hasRapidRig);
    const curve = sampleFalloffCurve(weaponDef, stats, 80, 10);
    const baseCurve = sampleFalloffCurve(weaponDef, baseStats, 80, 10);
    const maxDmg = Math.max(
      10,
      ...curve.map((p) => p.damage),
      ...baseCurve.map((p) => p.damage)
    );
    const toPoints = (arr: typeof curve) =>
      arr
        .map((p) => {
          const x = (p.distanceM / 80) * 220;
          const y = 42 - (p.damage / maxDmg) * 34;
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');
    return {
      stats,
      baseStats,
      cmp,
      curve,
      modPts: toPoints(curve),
      basePts: toPoints(baseCurve),
      dpsDelta: cmp.dps - cmp.baseDps,
      ttkDelta: cmp.ttkMs - cmp.baseTtkMs,
      adsDeltaMs: Math.round(stats.adsTimeMs - baseStats.adsTimeMs),
    };
  }, [slot.primaryWeapon, slot.attachments, hasRapidRig, weaponDef]);

  if (!visible) return null;

  const { stats, baseStats, cmp, curve, modPts, basePts, dpsDelta, ttkDelta, adsDeltaMs } = computed;
  const killsForWeapon = weaponKills[slot.primaryWeapon] ?? 0;

  const setAttachment = <K extends keyof AttachmentSelection>(key: K, val: AttachmentSelection[K]) => {
    onUpdateLoadout(safeIndex, {
      ...slot,
      attachments: { ...slot.attachments, [key]: val },
    });
  };

  // Swap instead of duplicating a perk across slots
  const togglePerk = (perkId: PerkId, slotIdx: number) => {
    const next: [PerkId, PerkId, PerkId] = [...slot.perks];
    const existingIdx = next.indexOf(perkId);
    if (existingIdx !== -1 && existingIdx !== slotIdx) {
      next[existingIdx] = next[slotIdx];
    }
    next[slotIdx] = perkId;
    onUpdateLoadout(safeIndex, { ...slot, perks: next });
  };

  const selectWeapon = (wid: WeaponId) => {
    const w = WEAPONS[wid];
    const nextWeaponKills = weaponKills[wid] ?? 0;
    const sanitizedCamo: CamoId = isCamoUnlocked(slot.camo, nextWeaponKills)
      ? slot.camo
      : 'matte_carbon';
    onUpdateLoadout(safeIndex, {
      ...slot,
      primaryWeapon: wid,
      camo: sanitizedCamo,
      attachments: {
        ...slot.attachments,
        optic: w.allowedOptics.includes(slot.attachments.optic)
          ? slot.attachments.optic
          : 'iron',
      },
    });
  };

  const statRows = [
    { label: 'Damage', val: stats.damage * stats.pellets, base: baseStats.damage * baseStats.pellets, max: 160, unit: '' },
    { label: 'Fire Rate', val: stats.fireRateRpm, base: baseStats.fireRateRpm, max: 1000, unit: '' },
    { label: 'Range', val: stats.range, base: baseStats.range, max: 120, unit: 'm' },
    { label: 'Recoil Ctrl', val: stats.recoilControl, base: baseStats.recoilControl, max: 100, unit: '' },
    {
      label: 'ADS Speed',
      val: 480 - stats.adsTimeMs,
      base: 480 - baseStats.adsTimeMs,
      max: 400,
      unit: 'ms',
      displayVal: `${Math.round(stats.adsTimeMs)}ms`,
      displayDelta: adsDeltaMs !== 0 ? `${adsDeltaMs > 0 ? '+' : ''}${adsDeltaMs}ms` : '',
      invertDelta: true,
    },
    { label: 'Mobility', val: stats.mobility, base: baseStats.mobility, max: 100, unit: '' },
    { label: 'Magazine', val: stats.magSize, base: baseStats.magSize, max: 110, unit: '' },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="gunsmith-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
    >
      <div className="w-[min(1180px,96vw)] h-[min(760px,92vh)] bg-[#0A0E14] border border-white/15 flex flex-col clip-tac overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3.5 border-b border-white/12">
          <div className="flex flex-wrap items-center gap-4">
            <h2
              id="gunsmith-dialog-title"
              className="font-display text-3xl font-bold tracking-wider text-white uppercase"
            >
              Gunsmith
            </h2>
            <div className="flex items-center gap-1.5">
              {loadouts.map((lo, idx) => (
                <button
                  key={lo.id}
                  type="button"
                  onClick={() => onSelectSlot(idx)}
                  className={`px-3 py-1.5 text-xs font-display font-bold tracking-wider uppercase border cursor-pointer transition-colors ${
                    idx === safeIndex
                      ? 'bg-amber-500 text-slate-950 border-amber-300'
                      : 'bg-slate-900/70 text-slate-300 border-white/10 hover:border-white/30'
                  }`}
                >
                  {idx + 1}. {lo.name}
                </button>
              ))}
            </div>
            <input
              type="text"
              aria-label="Rename active loadout"
              maxLength={18}
              value={slot.name}
              onChange={(e) =>
                onUpdateLoadout(safeIndex, {
                  ...slot,
                  name: e.target.value,
                })
              }
              onBlur={(e) => {
                const trimmed = e.target.value.trim();
                if (!trimmed) {
                  onUpdateLoadout(safeIndex, {
                    ...slot,
                    name: `LOADOUT ${safeIndex + 1}`,
                  });
                }
              }}
              className="bg-slate-900/80 border border-white/12 px-2.5 py-1 text-xs font-mono-num text-slate-200 w-36 focus:outline-none focus:border-amber-400"
            />
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onOpenRange}
              className="flex items-center gap-2 px-4 py-1.5 bg-cyan-500/90 hover:bg-cyan-400 text-slate-950 font-display text-sm font-bold tracking-wider uppercase cursor-pointer"
            >
              <Target className="w-4 h-4" />
              Test in Range
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Gunsmith"
              className="p-1.5 text-slate-400 hover:text-white border border-white/10 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body split */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] min-h-0">
          {/* Left: 3D Preview + Live Stat Bars */}
          <div className="flex flex-col p-5 gap-4 border-r border-white/10 min-h-0">
            <div className="flex items-baseline justify-between">
              <div>
                <div className="font-mono-num text-xs text-amber-400 tracking-widest">
                  {weaponDef.code} · {weaponDef.weaponClass}
                </div>
                <div className="font-display text-4xl font-bold text-white leading-none">
                  {weaponDef.name}
                </div>
              </div>
              <div className="text-right text-xs text-slate-400 max-w-[220px]">
                {weaponDef.role}
              </div>
            </div>

            <div className="flex-1 min-h-[240px]">
              <GunsmithPreview
                weaponId={slot.primaryWeapon}
                attachments={slot.attachments}
                camo={slot.camo}
                weaponWear={slot.weaponWear}
                reticleShape={slot.reticleShape}
                reticleColor={slot.reticleColor}
              />
            </div>

            {/* Stat Bars */}
            <div className="grid grid-cols-2 gap-x-6 gap-y-2 pt-1">
              {statRows.map((row) => {
                const pct = Math.max(4, Math.min(100, (row.val / row.max) * 100));
                const basePct = Math.max(4, Math.min(100, (row.base / row.max) * 100));
                const delta = row.val - row.base;
                return (
                  <div key={row.label} className="flex flex-col gap-0.5">
                    <div className="flex justify-between text-[11px] font-mono-num">
                      <span className="text-slate-400 uppercase">{row.label}</span>
                      <span
                        className={
                          delta > 0.4
                            ? 'text-cyan-300 font-semibold'
                            : delta < -0.4
                              ? 'text-red-400 font-semibold'
                              : 'text-slate-200'
                        }
                      >
                        {row.displayVal ?? `${Math.round(row.val)}${row.unit}`}
                        {row.displayDelta ? ` (${row.displayDelta})` : ''}
                      </span>
                    </div>
                    <div className="h-1.5 bg-slate-800 relative overflow-hidden">
                      <div
                        className="absolute inset-y-0 left-0 bg-slate-500/70"
                        style={{ width: `${basePct}%` }}
                      />
                      <div
                        className={`absolute inset-y-0 left-0 ${
                          delta > 0.4 ? 'bg-cyan-400' : delta < -0.4 ? 'bg-red-400' : 'bg-amber-400'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Live DPS / TTK / Falloff Curve (with base curve overlay) */}
            <div className="border-t border-white/10 pt-2.5 grid grid-cols-[1fr_228px] gap-4 items-center">
              <div className="grid grid-cols-3 gap-2 font-mono-num text-[11px]">
                <div>
                  <div className="text-[10px] text-slate-400 uppercase">DPS</div>
                  <div className="text-white font-semibold" title={`Sustained (incl. reload): ${cmp.sustainedDps}`}>
                    {cmp.dps}{' '}
                    {dpsDelta !== 0 && (
                      <span className={dpsDelta > 0 ? 'text-cyan-300' : 'text-red-400'}>
                        ({dpsDelta > 0 ? '+' : ''}
                        {dpsDelta})
                      </span>
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400 uppercase">TTK 100</div>
                  <div className="text-white font-semibold">
                    {cmp.ttkLabel}{' '}
                    {ttkDelta !== 0 && (
                      <span className={ttkDelta < 0 ? 'text-cyan-300' : 'text-red-400'}>
                        ({ttkDelta > 0 ? '+' : ''}
                        {ttkDelta})
                      </span>
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400 uppercase">ADS / RLD</div>
                  <div className="text-white font-semibold">
                    {Math.round(stats.adsTimeMs)}ms / {stats.reloadTimeSec.toFixed(1)}s
                  </div>
                </div>
              </div>
              <div className="flex flex-col gap-0.5">
                <div className="flex justify-between font-mono-num text-[9px] text-slate-400 uppercase">
                  <span>0m · {curve[0]?.damage ?? 0}</span>
                  <span>Falloff (Base/Mod)</span>
                  <span>80m · {curve[curve.length - 1]?.damage ?? 0}</span>
                </div>
                <svg
                  viewBox="0 0 220 46"
                  className="w-full h-12 bg-slate-900/80 border border-white/10"
                  role="img"
                  aria-label="Damage falloff curve comparing base and modified weapon"
                >
                  <line x1="0" y1="24" x2="220" y2="24" stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
                  <polyline
                    fill="none"
                    stroke="rgba(148,163,184,0.6)"
                    strokeWidth="1.5"
                    strokeDasharray="4 3"
                    points={basePts}
                  />
                  <polyline
                    fill="none"
                    stroke="#22d3ee"
                    strokeWidth="2"
                    points={modPts}
                  />
                </svg>
                <div className="flex justify-between font-mono-num text-[9px] text-cyan-300/80">
                  <span>DROP 50m: {Math.round(estimateBallisticDropMeters(50, stats.bulletVelocity, weaponDef.weaponClass) * 100)}cm</span>
                  <span>100m: {Math.round(estimateBallisticDropMeters(100, stats.bulletVelocity, weaponDef.weaponClass) * 100)}cm</span>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Customization Tabs */}
          <div className="flex flex-col min-h-0">
            <div className="flex border-b border-white/10 px-5 pt-3 gap-4">
              {(['weapons', 'attachments', 'camo', 'perks'] as GunsmithTab[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTab(t)}
                  className={`pb-2.5 text-sm font-display font-bold tracking-wider uppercase border-b-2 transition-colors cursor-pointer ${
                    tab === t
                      ? 'text-amber-400 border-amber-400'
                      : 'text-slate-400 border-transparent hover:text-white'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto tac-scroll p-5 flex flex-col gap-5">
              {tab === 'weapons' && (
                <div className="grid grid-cols-1 gap-2">
                  {PRIMARY_WEAPON_IDS.map((wid) => {
                    const w = WEAPONS[wid];
                    const selected = slot.primaryWeapon === wid;
                    return (
                      <button
                        key={wid}
                        type="button"
                        onClick={() => selectWeapon(wid)}
                        className={`text-left px-4 py-3 border flex items-center justify-between transition-colors cursor-pointer ${
                          selected
                            ? 'bg-amber-500/18 border-amber-400 text-white'
                            : 'bg-slate-900/60 border-white/10 text-slate-200 hover:border-white/30'
                        }`}
                      >
                        <div>
                          <div className="font-mono-num text-[11px] text-amber-400">
                            {w.code} · {w.weaponClass}
                          </div>
                          <div className="font-display text-2xl font-bold leading-none">
                            {w.name}
                          </div>
                          <div className="text-xs text-slate-400 mt-1">{w.role}</div>
                        </div>
                        <div className="font-mono-num text-xs text-slate-400">
                          {weaponKills[wid] ?? 0} KILLS
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {tab === 'attachments' && (
                <>
                  {/* Optic */}
                  <div>
                    <div className="text-xs font-mono-num tracking-widest text-slate-400 uppercase mb-2">
                      Optic
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {weaponDef.allowedOptics.map((oid) => {
                        const a = OPTIC_ATTACHMENTS[oid];
                        return (
                          <button
                            key={oid}
                            type="button"
                            onClick={() => setAttachment('optic', oid)}
                            className={`text-left p-2.5 border cursor-pointer transition-colors ${
                              slot.attachments.optic === oid
                                ? 'bg-amber-500/20 border-amber-400 text-white'
                                : 'bg-slate-900/60 border-white/10 text-slate-300 hover:border-white/25'
                            }`}
                          >
                            <div className="font-semibold text-sm">{a.name}</div>
                            <div className="text-[11px] text-slate-400">{a.summary}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Muzzle */}
                  <div>
                    <div className="text-xs font-mono-num tracking-widest text-slate-400 uppercase mb-2">
                      Muzzle
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {Object.values(MUZZLE_ATTACHMENTS).map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => setAttachment('muzzle', a.id)}
                          className={`text-left p-2.5 border cursor-pointer transition-colors ${
                            slot.attachments.muzzle === a.id
                              ? 'bg-amber-500/20 border-amber-400 text-white'
                              : 'bg-slate-900/60 border-white/10 text-slate-300 hover:border-white/25'
                          }`}
                        >
                          <div className="font-semibold text-sm">{a.name}</div>
                          <div className="text-[11px] text-slate-400">{a.summary}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Barrel */}
                  <div>
                    <div className="text-xs font-mono-num tracking-widest text-slate-400 uppercase mb-2">
                      Barrel
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {Object.values(BARREL_ATTACHMENTS).map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => setAttachment('barrel', a.id)}
                          className={`text-left p-2.5 border cursor-pointer transition-colors ${
                            slot.attachments.barrel === a.id
                              ? 'bg-amber-500/20 border-amber-400 text-white'
                              : 'bg-slate-900/60 border-white/10 text-slate-300 hover:border-white/25'
                          }`}
                        >
                          <div className="font-semibold text-xs">{a.name}</div>
                          <div className="text-[10px] text-slate-400 mt-0.5">{a.summary}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Underbarrel */}
                  <div>
                    <div className="text-xs font-mono-num tracking-widest text-slate-400 uppercase mb-2">
                      Underbarrel
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {Object.values(UNDERBARREL_ATTACHMENTS).map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => setAttachment('underbarrel', a.id)}
                          className={`text-left p-2.5 border cursor-pointer transition-colors ${
                            slot.attachments.underbarrel === a.id
                              ? 'bg-amber-500/20 border-amber-400 text-white'
                              : 'bg-slate-900/60 border-white/10 text-slate-300 hover:border-white/25'
                          }`}
                        >
                          <div className="font-semibold text-sm">{a.name}</div>
                          <div className="text-[11px] text-slate-400">{a.summary}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Magazine */}
                  <div>
                    <div className="text-xs font-mono-num tracking-widest text-slate-400 uppercase mb-2">
                      Magazine
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {Object.values(MAGAZINE_ATTACHMENTS).map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => setAttachment('magazine', a.id)}
                          className={`text-left p-2.5 border cursor-pointer transition-colors ${
                            slot.attachments.magazine === a.id
                              ? 'bg-amber-500/20 border-amber-400 text-white'
                              : 'bg-slate-900/60 border-white/10 text-slate-300 hover:border-white/25'
                          }`}
                        >
                          <div className="font-semibold text-sm">{a.name}</div>
                          <div className="text-[11px] text-slate-400">{a.summary}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {tab === 'camo' && (
                <div className="flex flex-col gap-5">
                  <div className="grid grid-cols-2 gap-3">
                    {(Object.keys(CAMOS) as CamoId[]).map((cid) => {
                      const camo = CAMOS[cid];
                      const unlocked = isCamoUnlocked(cid, killsForWeapon);
                      const active = slot.camo === cid;
                      const progressPct =
                        camo.unlockKills > 0
                          ? Math.max(0, Math.min(100, (killsForWeapon / camo.unlockKills) * 100))
                          : 100;
                      return (
                        <button
                          key={cid}
                          type="button"
                          disabled={!unlocked}
                          onClick={() => onUpdateLoadout(safeIndex, { ...slot, camo: cid })}
                          className={`text-left p-3 border transition-colors ${
                            active
                              ? 'border-amber-400 bg-amber-500/15'
                              : unlocked
                                ? 'border-white/12 bg-slate-900/60 hover:border-white/30 cursor-pointer'
                                : 'border-white/5 bg-slate-950/60 opacity-65 cursor-not-allowed'
                          }`}
                        >
                          <div className="flex items-center gap-3 mb-2">
                            <div
                              className="w-10 h-10 border border-white/20 shrink-0"
                              style={{
                                background: `linear-gradient(135deg, ${camo.primaryHex} 0%, ${camo.secondaryHex} 60%, ${camo.accentHex} 100%)`,
                              }}
                            />
                            <div className="min-w-0">
                              <div className="font-display text-lg font-bold text-white leading-none truncate">
                                {camo.name}
                              </div>
                              <div className="text-[11px] font-mono-num text-slate-400 mt-1 flex items-center gap-1">
                                {!unlocked && <Lock className="w-3 h-3 shrink-0" />}
                                {unlocked
                                  ? 'UNLOCKED'
                                  : `${killsForWeapon}/${camo.unlockKills} KILLS`}
                              </div>
                            </div>
                          </div>
                          <div className="h-1 bg-slate-800 overflow-hidden">
                            <div
                              className={unlocked ? 'h-full bg-cyan-400' : 'h-full bg-amber-400'}
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Surface Wear & Scratch Slider */}
                  <div className="bg-slate-900/60 border border-white/10 p-3 flex flex-col gap-2">
                    <div className="flex justify-between text-[11px] font-mono-num uppercase">
                      <span className="text-slate-400">Finish Wear</span>
                      <span className="text-amber-300">
                        {(slot.weaponWear ?? 0) < 0.15
                          ? 'Factory New'
                          : (slot.weaponWear ?? 0) < 0.5
                            ? 'Field-Tested'
                            : 'Battle-Scarred'}{' '}
                        ({Math.round((slot.weaponWear ?? 0) * 100)}%)
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="Weapon finish wear"
                      min={0}
                      max={100}
                      value={Math.round((slot.weaponWear ?? 0) * 100)}
                      onChange={(e) =>
                        onUpdateLoadout(safeIndex, {
                          ...slot,
                          weaponWear: Number(e.target.value) / 100,
                        })
                      }
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </div>

                  {/* Custom Optic Reticle Shape & Color */}
                  <div className="bg-slate-900/60 border border-white/10 p-3 flex flex-col gap-2.5">
                    <div className="text-[11px] font-mono-num text-slate-400 uppercase">
                      Optic Reticle
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {(['dot', 'chevron', 'cross', 'circle_dot'] as ReticleShape[]).map((rs) => (
                        <button
                          key={rs}
                          type="button"
                          onClick={() => onUpdateLoadout(safeIndex, { ...slot, reticleShape: rs })}
                          className={`py-1.5 text-[10px] font-mono-num uppercase border cursor-pointer ${
                            (slot.reticleShape ?? 'dot') === rs
                              ? 'bg-cyan-500 text-slate-950 border-cyan-200 font-bold'
                              : 'bg-slate-950/70 text-slate-300 border-white/12'
                          }`}
                        >
                          {rs.replace('_', ' ')}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      {['#f59e0b', '#22d3ee', '#4ade80', '#f87171', '#f8fafc'].map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          aria-label={`Set reticle color ${hex}`}
                          onClick={() => onUpdateLoadout(safeIndex, { ...slot, reticleColor: hex })}
                          className={`w-6 h-6 border cursor-pointer ${
                            (slot.reticleColor ?? '#f59e0b') === hex
                              ? 'border-white scale-110'
                              : 'border-white/25'
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </div>

                  {/* MRDN Blueprint Share Code */}
                  <div className="bg-slate-900/60 border border-white/10 p-3 flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-mono-num text-slate-400 uppercase">
                        Loadout Blueprint Code
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const code = encodeBlueprintCode(slot);
                          setBlueprintInput(code);
                          navigator.clipboard?.writeText(code).catch(() => {});
                          setBlueprintStatus('Blueprint copied.');
                        }}
                        className="px-2 py-0.5 text-[10px] font-mono-num uppercase border border-cyan-500/50 text-cyan-300 hover:bg-cyan-950/50 cursor-pointer"
                      >
                        Copy Code
                      </button>
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        aria-label="Blueprint share code"
                        placeholder="MRDN-ar41_vexor-..."
                        value={blueprintInput}
                        onChange={(e) => setBlueprintInput(e.target.value)}
                        className="flex-1 bg-slate-950 border border-white/15 px-2.5 py-1 text-[11px] font-mono-num text-slate-200 focus:outline-none focus:border-amber-400"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const decoded = decodeBlueprintCode(blueprintInput);
                          if (!decoded) {
                            setBlueprintStatus('Invalid MRDN code.');
                            return;
                          }
                          onUpdateLoadout(safeIndex, {
                            ...slot,
                            primaryWeapon: decoded.primaryWeapon,
                            attachments: decoded.attachments,
                            camo: isCamoUnlocked(decoded.camo, weaponKills[decoded.primaryWeapon] ?? 0)
                              ? decoded.camo
                              : 'matte_carbon',
                            weaponWear: decoded.weaponWear,
                            reticleShape: decoded.reticleShape,
                            reticleColor: decoded.reticleColor,
                          });
                          setBlueprintStatus('Blueprint imported.');
                        }}
                        className="px-3 py-1 text-[10px] font-mono-num uppercase bg-amber-500 text-slate-950 font-bold cursor-pointer"
                      >
                        Apply
                      </button>
                    </div>
                    {blueprintStatus && (
                      <div className="text-[10px] font-mono-num text-cyan-300">{blueprintStatus}</div>
                    )}
                  </div>
                </div>
              )}

              {tab === 'perks' && (
                <div className="flex flex-col gap-5">
                  {[0, 1, 2].map((sIdx) => (
                    <div key={sIdx}>
                      <div className="text-xs font-mono-num tracking-widest text-slate-400 uppercase mb-2">
                        Perk Slot {sIdx + 1}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {(Object.keys(PERKS) as PerkId[]).map((pid) => {
                          const perk = PERKS[pid];
                          const active = slot.perks[sIdx] === pid;
                          return (
                            <button
                              key={pid}
                              type="button"
                              onClick={() => togglePerk(pid, sIdx)}
                              className={`text-left p-2.5 border cursor-pointer transition-colors ${
                                active
                                  ? 'bg-cyan-500/18 border-cyan-400 text-white'
                                  : 'bg-slate-900/60 border-white/10 text-slate-300 hover:border-white/25'
                              }`}
                            >
                              <div className="font-semibold text-sm">{perk.name}</div>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                {perk.description}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}

                  <div>
                    <div className="text-xs font-mono-num tracking-widest text-slate-400 uppercase mb-2">
                      Tactical Utility [4]
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {(['flashbang', 'smoke'] as TacticalId[]).map((tac) => (
                        <button
                          key={tac}
                          type="button"
                          onClick={() => onUpdateLoadout(safeIndex, { ...slot, tactical: tac })}
                          className={`text-left p-2.5 border cursor-pointer ${
                            slot.tactical === tac
                              ? 'bg-amber-500/20 border-amber-400 text-white'
                              : 'bg-slate-900/60 border-white/10 text-slate-300'
                          }`}
                        >
                          <div className="font-semibold text-sm uppercase">
                            {tac === 'flashbang' ? 'EMP Flashbang' : 'Smoke Screen'}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {tac === 'flashbang'
                              ? 'Blinds & disorients hostiles in blast radius.'
                              : 'Deploys dense visual cover plume.'}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
