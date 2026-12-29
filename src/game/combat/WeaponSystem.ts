import { getHitZoneMultiplier } from '../core/Physics';
import {
  computeWeaponDamageAtDistance,
  computeWeaponStats,
  getEffectiveFalloffDistances,
} from '../data/weapons';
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
  sustainedDps: number;
  baseSustainedDps: number;
  ttkMs: number;
  baseTtkMs: number;
  ttkLabel: string;
  baseTtkLabel: string;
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

export interface RecoilProfile {
  verticalRecovery: number;
  horizontalRecovery: number;
  firstShotKickMult: number;
  sustainedSettleFactor: number;
}

export interface ReloadAudioProfile {
  magOutPitch: number;
  magInPitch: number;
  boltPitch: number;
  tailGain: number;
  boltRackGain: number;
  requiresBoltRack: boolean;
  mechanicalAccent: 'slide' | 'bolt' | 'pump' | 'top_cover' | 'standard';
  stageTiming: [number, number, number];
}

/**
 * Class- and attachment-aware recoil recovery profile differentiating
 * vertical vs. horizontal settle, first-shot kick, and sustained-fire damping.
 */
export function getRecoilProfile(
  weaponClass: WeaponClass,
  attachments?: Partial<Pick<AttachmentSelection, 'muzzle' | 'underbarrel'>>
): RecoilProfile {
  let profile: RecoilProfile;
  switch (weaponClass) {
    case 'PISTOL':
      profile = {
        verticalRecovery: 14.0,
        horizontalRecovery: 16.5,
        firstShotKickMult: 1.15,
        sustainedSettleFactor: 0.92,
      };
      break;
    case 'SMG':
      profile = {
        verticalRecovery: 11.5,
        horizontalRecovery: 10.2,
        firstShotKickMult: 1.2,
        sustainedSettleFactor: 0.88,
      };
      break;
    case 'AR':
      profile = {
        verticalRecovery: 9.2,
        horizontalRecovery: 11.0,
        firstShotKickMult: 1.32,
        sustainedSettleFactor: 0.82,
      };
      break;
    case 'BR':
      profile = {
        verticalRecovery: 7.8,
        horizontalRecovery: 10.8,
        firstShotKickMult: 1.18,
        sustainedSettleFactor: 0.86,
      };
      break;
    case 'LMG':
      profile = {
        verticalRecovery: 6.4,
        horizontalRecovery: 7.2,
        firstShotKickMult: 1.45,
        sustainedSettleFactor: 0.72,
      };
      break;
    case 'SG':
      profile = {
        verticalRecovery: 5.5,
        horizontalRecovery: 8.6,
        firstShotKickMult: 1.5,
        sustainedSettleFactor: 1.0,
      };
      break;
    case 'SR':
      profile = {
        verticalRecovery: 4.2,
        horizontalRecovery: 9.4,
        firstShotKickMult: 1.6,
        sustainedSettleFactor: 1.0,
      };
      break;
  }

  let vMult = 1.0;
  let hMult = 1.0;
  let firstMult = 1.0;
  let settleMult = 1.0;

  if (attachments?.muzzle === 'compensator') {
    vMult *= 1.16;
    hMult *= 1.05;
    firstMult *= 0.9;
  } else if (attachments?.muzzle === 'muzzle_brake') {
    vMult *= 1.1;
    hMult *= 1.15;
    firstMult *= 0.92;
  } else if (attachments?.muzzle === 'suppressor') {
    vMult *= 1.05;
    hMult *= 1.04;
    settleMult *= 0.95;
  }

  if (attachments?.underbarrel === 'vertical') {
    vMult *= 1.14;
    hMult *= 1.12;
    settleMult *= 0.9;
  } else if (attachments?.underbarrel === 'angled') {
    hMult *= 1.1;
    firstMult *= 0.92;
  } else if (attachments?.underbarrel === 'laser') {
    hMult *= 1.04;
  }

  return {
    verticalRecovery: Math.round(profile.verticalRecovery * vMult * 100) / 100,
    horizontalRecovery: Math.round(profile.horizontalRecovery * hMult * 100) / 100,
    firstShotKickMult: Math.round(profile.firstShotKickMult * firstMult * 100) / 100,
    sustainedSettleFactor: Math.round(profile.sustainedSettleFactor * settleMult * 100) / 100,
  };
}

/**
 * Class-specific vertical recoil recovery rate (units/sec).
 */
export function getClassRecoilRecoveryRate(weaponClass: WeaponClass): number {
  return getRecoilProfile(weaponClass).verticalRecovery;
}

export function getReloadAudioProfile(
  magazine: MagazineId,
  weaponClass: WeaponClass = 'AR',
  isEmpty = false
): ReloadAudioProfile {
  let magOutPitch = 1.0;
  let magInPitch = 1.0;
  let boltPitch = 1.0;
  let tailGain = 1.0;

  switch (magazine) {
    case 'fast_pull':
      magOutPitch = 1.24;
      magInPitch = 1.28;
      boltPitch = 1.15;
      tailGain = 0.9;
      break;
    case 'extended':
      magOutPitch = 0.84;
      magInPitch = 0.86;
      boltPitch = 0.92;
      tailGain = 1.2;
      break;
    case 'hv_armor':
      magOutPitch = 1.04;
      magInPitch = 1.12;
      boltPitch = 1.08;
      tailGain = 1.1;
      break;
    default:
      break;
  }

  let mechanicalAccent: ReloadAudioProfile['mechanicalAccent'] = 'standard';
  let stageTiming: [number, number, number] = [0.22, 0.56, 0.82];
  let classPitch = 1.0;

  switch (weaponClass) {
    case 'LMG':
      mechanicalAccent = 'top_cover';
      classPitch = 0.78;
      stageTiming = [0.18, 0.52, 0.86];
      tailGain *= 1.25;
      break;
    case 'SG':
      mechanicalAccent = 'pump';
      classPitch = 0.86;
      stageTiming = [0.25, 0.58, 0.84];
      tailGain *= 1.12;
      break;
    case 'SR':
      mechanicalAccent = 'bolt';
      classPitch = 0.9;
      stageTiming = [0.24, 0.54, 0.8];
      tailGain *= 1.08;
      break;
    case 'PISTOL':
      mechanicalAccent = 'slide';
      classPitch = 1.24;
      stageTiming = [0.2, 0.52, 0.78];
      tailGain *= 0.82;
      break;
    case 'SMG':
      classPitch = 1.14;
      stageTiming = [0.2, 0.54, 0.8];
      break;
    case 'BR':
      classPitch = 1.04;
      break;
    case 'AR':
      break;
  }

  return {
    magOutPitch: Math.round(magOutPitch * classPitch * 100) / 100,
    magInPitch: Math.round(magInPitch * classPitch * 100) / 100,
    boltPitch: Math.round(boltPitch * classPitch * (isEmpty ? 0.95 : 1.08) * 100) / 100,
    tailGain: Math.round(tailGain * (isEmpty ? 1.1 : 0.92) * 100) / 100,
    boltRackGain: isEmpty ? 1.0 : 0.0,
    requiresBoltRack: isEmpty,
    mechanicalAccent,
    stageTiming,
  };
}

export function getEffectivePerShotDamage(
  stats: WeaponStats,
  weapon?: WeaponDefinition,
  zone: HitZone = 'upper_torso'
): number {
  const zoneMult = weapon
    ? getHitZoneMultiplier(
        zone,
        weapon.headshotMultiplier,
        weapon.upperTorsoMultiplier,
        weapon.lowerTorsoMultiplier,
        weapon.limbMultiplier
      )
    : 1.0;
  return stats.damage * stats.pellets * zoneMult;
}

export function computeWeaponDps(
  stats: WeaponStats,
  weapon?: WeaponDefinition,
  zone: HitZone = 'upper_torso'
): number {
  const perShot = getEffectivePerShotDamage(stats, weapon, zone);
  const secPerShot = 60 / Math.max(1, stats.fireRateRpm);
  if (stats.burstCount > 1 && stats.burstDelayMs > 0) {
    const burstCycleSec = (stats.burstCount - 1) * secPerShot + stats.burstDelayMs / 1000;
    const effectiveRps = stats.burstCount / Math.max(0.001, burstCycleSec);
    return Math.round(perShot * effectiveRps);
  }
  return Math.round(perShot / secPerShot);
}

export function computeSustainedDps(
  stats: WeaponStats,
  weapon?: WeaponDefinition,
  zone: HitZone = 'upper_torso'
): number {
  const perShot = getEffectivePerShotDamage(stats, weapon, zone);
  const magRounds = Math.max(1, stats.magSize);
  const secPerShot = 60 / Math.max(1, stats.fireRateRpm);
  let magFireSec: number;
  if (stats.burstCount > 1 && stats.burstDelayMs > 0) {
    const fullBursts = Math.floor((magRounds - 1) / stats.burstCount);
    const rem = (magRounds - 1) % stats.burstCount;
    magFireSec =
      fullBursts * ((stats.burstCount - 1) * secPerShot + stats.burstDelayMs / 1000) +
      rem * secPerShot;
  } else {
    magFireSec = (magRounds - 1) * secPerShot;
  }
  const cycleSec = Math.max(0.1, magFireSec + stats.reloadTimeSec);
  return Math.round((perShot * magRounds) / cycleSec);
}

export function computeWeaponTtkMs(
  stats: WeaponStats,
  targetHp = 100,
  weapon?: WeaponDefinition,
  zone: HitZone = 'upper_torso'
): number {
  const perShot = Math.max(1, getEffectivePerShotDamage(stats, weapon, zone));
  const shotsToKill = Math.ceil(targetHp / perShot);
  if (shotsToKill <= 1) return 0;
  const secPerShot = 60 / Math.max(1, stats.fireRateRpm);
  const k = shotsToKill - 1;
  if (stats.burstCount > 1 && stats.burstDelayMs > 0) {
    const fullBursts = Math.floor(k / stats.burstCount);
    const remShots = k % stats.burstCount;
    const totalSec =
      fullBursts * ((stats.burstCount - 1) * secPerShot + stats.burstDelayMs / 1000) +
      remShots * secPerShot;
    return Math.round(totalSec * 1000);
  }
  return Math.round(k * secPerShot * 1000);
}

export function formatTtkLabel(ttkMs: number): string {
  return ttkMs <= 0 ? 'INSTANT' : `${ttkMs}ms`;
}

export function computeWeaponComparisonDelta(
  weapon: WeaponDefinition,
  attachments: AttachmentSelection,
  hasRapidRig = false
): WeaponComparisonDelta {
  const base = weapon.baseStats;
  const modded = computeWeaponStats(weapon.id, attachments, hasRapidRig);
  const dps = computeWeaponDps(modded, weapon);
  const baseDps = computeWeaponDps(base, weapon);
  const sustainedDps = computeSustainedDps(modded, weapon);
  const baseSustainedDps = computeSustainedDps(base, weapon);
  const ttkMs = computeWeaponTtkMs(modded, 100, weapon);
  const baseTtkMs = computeWeaponTtkMs(base, 100, weapon);

  return {
    dps,
    baseDps,
    sustainedDps,
    baseSustainedDps,
    ttkMs,
    baseTtkMs,
    ttkLabel: formatTtkLabel(ttkMs),
    baseTtkLabel: formatTtkLabel(baseTtkMs),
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
  steps = 8,
  zone: HitZone = 'upper_torso'
): FalloffSamplePoint[] {
  const safeSteps = Math.max(1, steps);
  const distances: number[] = [];
  for (let i = 0; i <= safeSteps; i++) {
    distances.push(Math.round((i / safeSteps) * maxDistanceM * 10) / 10);
  }
  const { dropStart, dropEnd } = getEffectiveFalloffDistances(weapon, stats);
  if (dropStart >= 0 && dropStart <= maxDistanceM) distances.push(dropStart);
  if (dropEnd >= 0 && dropEnd <= maxDistanceM) distances.push(dropEnd);
  distances.sort((a, b) => a - b);

  const unique: number[] = [];
  for (const d of distances) {
    if (unique.length === 0 || d - unique[unique.length - 1] > 0.05) {
      unique.push(d);
    }
  }

  const zoneMult = getHitZoneMultiplier(
    zone,
    weapon.headshotMultiplier,
    weapon.upperTorsoMultiplier,
    weapon.lowerTorsoMultiplier,
    weapon.limbMultiplier
  );

  return unique.map((distanceM) => {
    const raw = computeWeaponDamageAtDistance(weapon, stats, distanceM) * zoneMult;
    return { distanceM, damage: Math.round(raw * 10) / 10 };
  });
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
  if (hasArmor) {
    if (zone === 'head') {
      // Tactical helmet partially softens headshots without nullifying or ignoring armor stats
      const helmetFactor = Math.min(1.0, 0.84 * (0.75 + 0.25 * stats.armorMultiplier));
      dmg *= helmetFactor;
    } else if (zone === 'upper_torso' || zone === 'lower_torso') {
      dmg *= Math.min(1.0, 0.72 * stats.armorMultiplier);
    }
  }
  if (isWallbang) {
    const preWallbang = dmg;
    const minWallbangFloor = Math.max(4, Math.round(stats.damage * 0.2));
    dmg = Math.min(preWallbang, Math.max(minWallbangFloor, dmg * stats.wallbangMultiplier));
  }
  return Math.max(1, Math.round(dmg));
}
