import * as THREE from 'three';
import { WeaponClass } from '../types';
import { ViewmodelRig } from '../rendering/MeshBuilders';

export interface ReloadPoseOutput {
  tiltZ: number;
  tiltX: number;
  dropY: number;
  magOffsetY: number;
  magOffsetZ: number;
  boltOffsetZ: number;
}

/**
 * Computes weapon-class-specific reload choreography offsets (SR bolt rack,
 * SG pump rack, LMG belt latch lift, standard mag drop/insert for AR/BR/SMG/PISTOL).
 */
export function computeReloadChoreography(
  weaponClass: WeaponClass,
  progress: number
): ReloadPoseOutput {
  const p = Math.max(0, Math.min(1, progress));
  const out: ReloadPoseOutput = {
    tiltZ: 0,
    tiltX: 0,
    dropY: 0,
    magOffsetY: 0,
    magOffsetZ: 0,
    boltOffsetZ: 0,
  };

  if (weaponClass === 'SR') {
    if (p < 0.3) {
      const k = p / 0.3;
      out.tiltZ = 0.28 * k;
      out.dropY = -0.05 * k;
      out.magOffsetY = -0.14 * k;
    } else if (p < 0.62) {
      const k = (p - 0.3) / 0.32;
      out.tiltZ = 0.28;
      out.dropY = -0.05;
      out.magOffsetY = -0.14 * (1 - k);
    } else {
      const k = Math.sin(((p - 0.62) / 0.38) * Math.PI);
      out.tiltZ = 0.28 * (1 - (p - 0.62) / 0.38);
      out.tiltX = 0.14 * k;
      out.boltOffsetZ = 0.085 * k;
    }
    return out;
  }

  if (weaponClass === 'SG') {
    if (p < 0.58) {
      const k = Math.sin((p / 0.58) * Math.PI);
      out.tiltZ = 0.32 * k;
      out.tiltX = 0.12 * k;
      out.dropY = -0.04 * k;
      out.magOffsetY = -0.06 * k;
    } else {
      const k = Math.sin(((p - 0.58) / 0.42) * Math.PI);
      out.boltOffsetZ = 0.075 * k;
      out.tiltX = -0.06 * k;
    }
    return out;
  }

  if (weaponClass === 'LMG') {
    if (p < 0.35) {
      const k = p / 0.35;
      out.tiltZ = 0.38 * k;
      out.dropY = -0.065 * k;
      out.boltOffsetZ = 0.03 * k;
      out.magOffsetY = -0.18 * k;
    } else if (p < 0.72) {
      const k = (p - 0.35) / 0.37;
      out.tiltZ = 0.38;
      out.dropY = -0.065;
      out.magOffsetY = -0.18 * (1 - k);
      out.magOffsetZ = -0.02 * (1 - k);
    } else {
      const k = (p - 0.72) / 0.28;
      const slam = Math.sin(k * Math.PI);
      out.tiltZ = 0.38 * (1 - k);
      out.dropY = -0.065 * (1 - k) - 0.025 * slam;
      out.boltOffsetZ = 0.055 * slam;
    }
    return out;
  }

  // AR, BR, SMG, PISTOL crisp mag-drop & charging-handle rack
  const dip = Math.sin(Math.min(1, p / 0.85) * Math.PI);
  out.tiltZ = 0.24 * dip;
  out.dropY = -0.045 * dip;
  if (p < 0.36) {
    out.magOffsetY = -0.14 * (p / 0.36);
  } else if (p < 0.72) {
    out.magOffsetY = -0.14 * (1 - (p - 0.36) / 0.36);
  } else {
    const rack = Math.sin(((p - 0.72) / 0.28) * Math.PI);
    out.boltOffsetZ = 0.048 * rack;
  }
  return out;
}

const _laserWorldStart = new THREE.Vector3();
const _laserWorldDir = new THREE.Vector3();
const _laserQuat = new THREE.Quaternion();
const _laserEndLocal = new THREE.Vector3();
const _laserBaseGeoLen = 22;

/**
 * Updates 3D laser beam length and terminal dot placement against raycast distance.
 */
export function updateWeaponLaserVisuals(
  rig: ViewmodelRig | null,
  enabled: boolean,
  getDistance: (origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number) => number,
  maxDist = 38
): boolean {
  if (!rig?.weaponRig) return false;
  const beam = rig.weaponRig.laserBeam;
  const dot = rig.weaponRig.laserDot;
  if (!beam || !dot) return false;

  beam.visible = enabled;
  dot.visible = enabled;
  if (!enabled) return false;

  beam.getWorldPosition(_laserWorldStart);
  beam.getWorldQuaternion(_laserQuat);
  _laserWorldDir.set(0, 0, -1).applyQuaternion(_laserQuat).normalize();

  const hitDist = Math.max(0.25, Math.min(maxDist, getDistance(_laserWorldStart, _laserWorldDir, maxDist)));
  beam.scale.set(1, 1, hitDist / _laserBaseGeoLen);
  _laserEndLocal.set(beam.position.x, beam.position.y, beam.position.z - hitDist);
  dot.position.copy(_laserEndLocal);
  return true;
}

/**
 * Decays and clamps sustained-fire barrel heat in [0, 1].
 */
export function stepBarrelHeat(currentHeat: number, dt: number): number {
  const safeDt = Math.max(0, Math.min(0.2, dt));
  return Math.max(0, Math.min(1, currentHeat - safeDt * 0.24));
}

export function addShotBarrelHeat(currentHeat: number, weaponClass: WeaponClass): number {
  const add =
    weaponClass === 'LMG'
      ? 0.045
      : weaponClass === 'SG'
        ? 0.14
        : weaponClass === 'SR'
          ? 0.16
          : weaponClass === 'SMG'
            ? 0.038
            : 0.055;
  return Math.max(0, Math.min(1, currentHeat + add));
}
