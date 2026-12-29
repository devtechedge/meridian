import { getHitZoneMultiplier } from '../core/Physics';
import { computeWeaponDamageAtDistance, computeWeaponStats } from '../data/weapons';
import {
  AttachmentSelection,
  HitZone,
  MagazineId,
  WeaponClass,
  WeaponDefinition,
  WeaponStats,
} from '../types';

export interface WeaponComparisonDelta {
  dps: number;
  baseDps: number;
  ttkMs: number;
  baseTtkMs: number;
  adsDeltaMs: number;
  mobilityDelta: number;
  rangeDelta: number;
  recoilDelta: number;
  magDelta: number;
  reloadDeltaSec: number;
}

export interface FalloffSamplePoint {
  distanceM: number;
  damage: number;
}

/**
 * Class-specific recoil recovery rate (units/sec) giving each firearm distinct settle feel.
 */
export function getClassRecoilRecoveryRate(weaponClass: WeaponClass): number {
  switch (weaponClass) {
    case 'PISTOL':
      return 14.0;
    case 'SMG':
      return 11.5;
    case 'AR':
      return 9.2;
    case 'BR':
      return 7.8;
    case 'LMG':
      return 6.4;
    case 'SG':
      return 5.5;
    case 'SR':
      return 4.2;
  }
}

export function getReloadAudioProfile(magazine: MagazineId): {
  magOutPitch: number;
  magInPitch: number;
  boltPitch: number;
  tailGain: number;
} {
  switch (magazine) {
    case 'fast_pull':
      return { magOutPitch: 1.24, magInPitch: 1.28, boltPitch: 1.15, tailGain: 0.9 };
    case 'extended':
      return { magOutPitch: 0.84, magInPitch: 0.86, boltPitch: 0.92, tailGain: 1.2 };
    case 'hv_armor':
      return { magOutPitch: 1.04, magInPitch: 1.12, boltPitch: 1.08, tailGain: 1.1 };
    default:
      return { magOutPitch: 1.0, magInPitch: 1.0, boltPitch: 1.0, tailGain: 1.0 };
  }
}

export function computeWeaponDps(stats: WeaponStats): number {
  const perShot = stats.damage * stats.pellets;
  const rps = stats.fireRateRpm / 60;
  return Math.round(perShot * rps);
}

export function computeWeaponTtkMs(stats: WeaponStats, targetHp = 100): number {
  const perShot = Math.max(1, stats.damage * stats.pellets);
  const shotsToKill = Math.ceil(targetHp / perShot);
  if (shotsToKill <= 1) return 0;
  const secPerShot = 60 / Math.max(1, stats.fireRateRpm);
  return Math.round((shotsToKill - 1) * secPerShot * 1000);
}

export function computeWeaponComparisonDelta(
  weapon: WeaponDefinition,
  attachments: AttachmentSelection,
  hasRapidRig = false
): WeaponComparisonDelta {
  const base = weapon.baseStats;
  const modded = computeWeaponStats(weapon.id, attachments, hasRapidRig);
  const dps = computeWeaponDps(modded);
  const baseDps = computeWeaponDps(base);
  const ttkMs = computeWeaponTtkMs(modded);
  const baseTtkMs = computeWeaponTtkMs(base);

  return {
    dps,
    baseDps,
    ttkMs,
    baseTtkMs,
    adsDeltaMs: Math.round(modded.adsTimeMs - base.adsTimeMs),
    mobilityDelta: Math.round(modded.mobility - base.mobility),
    rangeDelta: Math.round(modded.range - base.range),
    recoilDelta: Math.round(modded.recoilControl - base.recoilControl),
    magDelta: modded.magSize - base.magSize,
    reloadDeltaSec: Math.round((modded.reloadTimeSec - base.reloadTimeSec) * 100) / 100,
  };
}

export function sampleFalloffCurve(
  weapon: WeaponDefinition,
  stats: WeaponStats,
  maxDistanceM = 80,
  steps = 8
): FalloffSamplePoint[] {
  const points: FalloffSamplePoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const distanceM = Math.round((i / steps) * maxDistanceM);
    const base = computeWeaponDamageAtDistance(weapon, stats, distanceM) * weapon.upperTorsoMultiplier;
    const damage = Math.round(base * 10) / 10;
    points.push({ distanceM, damage });
  }
  return points;
}

export function evaluateHitZoneDamage(
  weapon: WeaponDefinition,
  stats: WeaponStats,
  distanceM: number,
  zone: HitZone,
  hasArmor: boolean,
  isWallbang: boolean
): number {
  let dmg =
    computeWeaponDamageAtDistance(weapon, stats, distanceM) *
    getHitZoneMultiplier(
      zone,
      weapon.headshotMultiplier,
      weapon.upperTorsoMultiplier,
      weapon.lowerTorsoMultiplier,
      weapon.limbMultiplier
    );
  if (hasArmor && (zone === 'upper_torso' || zone === 'lower_torso')) {
    dmg *= Math.min(1.0, 0.72 * stats.armorMultiplier);
  }
  if (isWallbang) {
    dmg *= stats.wallbangMultiplier;
  }
  return Math.max(1, Math.round(dmg));
}
