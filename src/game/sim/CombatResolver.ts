import { FireMode, HitZone } from '../types';

export interface DamageInput {
  baseDamage: number;
  distanceM: number;
  dropStartM: number;
  dropEndM: number;
  minDamageRatio: number;
  hitZone: HitZone;
  headshotMult: number;
  upperTorsoMult: number;
  lowerTorsoMult: number;
  limbMult: number;
  armorMultiplier: number;
  targetArmor: number;
  wallbangMult?: number;
}

export interface DamageResult {
  hpDamage: number;
  armorDamage: number;
  totalDamage: number;
  zoneMult: number;
  falloffMult: number;
}

export function resolveShotDamage(input: DamageInput): DamageResult {
  let falloffMult = 1.0;
  if (input.distanceM > input.dropStartM) {
    const span = Math.max(1, input.dropEndM - input.dropStartM);
    const t = Math.max(0, Math.min(1, (input.distanceM - input.dropStartM) / span));
    falloffMult = 1 - t * (1 - Math.max(0.15, Math.min(1, input.minDamageRatio)));
  }

  const zoneMult =
    input.hitZone === 'head'
      ? input.headshotMult
      : input.hitZone === 'upper_torso'
        ? input.upperTorsoMult
        : input.hitZone === 'lower_torso'
          ? input.lowerTorsoMult
          : input.limbMult;

  const wb = input.wallbangMult ?? 1.0;
  const raw = Math.max(1, input.baseDamage * falloffMult * zoneMult * wb);

  if (input.targetArmor <= 0) {
    const hpDamage = Math.round(raw);
    return { hpDamage, armorDamage: 0, totalDamage: hpDamage, zoneMult, falloffMult };
  }

  const effectiveVsArmor = raw * Math.max(0.5, input.armorMultiplier);
  const armorAbsorb = Math.min(input.targetArmor, effectiveVsArmor * 0.62);
  const bleedThrough = Math.max(0, raw - armorAbsorb * 0.85);
  const armorDamage = Math.round(armorAbsorb);
  const hpDamage = Math.max(1, Math.round(bleedThrough));
  return {
    hpDamage,
    armorDamage,
    totalDamage: hpDamage + armorDamage,
    zoneMult,
    falloffMult,
  };
}

export function stepSuppression(current: number, dt: number, decayPerSec = 0.28): number {
  if (current <= 0) return 0;
  return Math.max(0, current - Math.max(0, dt) * decayPerSec);
}

export function addNearMissSuppression(
  current: number,
  closestDistM: number,
  weaponDamage: number
): number {
  if (closestDistM >= 4.2 || closestDistM < 0) return current;
  const proximity = 1 - closestDistM / 4.2;
  const caliberWeight = Math.min(1.4, Math.max(0.45, weaponDamage / 30));
  return Math.min(1, current + proximity * 0.34 * caliberWeight);
}

export function getFireModeModifiers(mode: FireMode): {
  recoilMult: number;
  spreadMult: number;
  rpmMult: number;
} {
  switch (mode) {
    case 'semi':
      return { recoilMult: 0.72, spreadMult: 0.68, rpmMult: 0.82 };
    case 'burst':
      return { recoilMult: 0.84, spreadMult: 0.8, rpmMult: 1.08 };
    default:
      return { recoilMult: 1.0, spreadMult: 1.0, rpmMult: 1.0 };
  }
}

export function computeShockwaveDamage(distanceM: number, radiusM: number, peakDamage: number): number {
  if (radiusM <= 0 || distanceM >= radiusM) return 0;
  const ratio = 1 - Math.max(0, distanceM) / radiusM;
  return Math.round(peakDamage * Math.pow(ratio, 1.4));
}

export interface AssistEntry {
  attackerId: string;
  damage: number;
  timestamp: number;
}

export function attributeKillAssists(
  damageLog: readonly AssistEntry[],
  killerId: string,
  nowSec: number,
  windowSec = 8.0,
  minDamage = 20
): string[] {
  const totals = new Map<string, number>();
  for (let i = 0; i < damageLog.length; i++) {
    const e = damageLog[i];
    if (e.attackerId === killerId) continue;
    if (nowSec - e.timestamp > windowSec) continue;
    totals.set(e.attackerId, (totals.get(e.attackerId) ?? 0) + e.damage);
  }
  const assists: string[] = [];
  for (const [id, dmg] of totals.entries()) {
    if (dmg >= minDamage) assists.push(id);
  }
  return assists;
}
